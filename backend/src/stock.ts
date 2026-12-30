import { HttpError } from "./http.js";
import type { Prisma } from "./generated/prisma/client.js";

export interface Movement {
  businessId: string;
  productId: string;
  branchId: string | null;
  /** Positive in, negative out. */
  quantity: number;
  type: "opening" | "purchase" | "sale" | "void" | "return" | "purchase_return" | "adjustment" | "damaged" | "expired" | "transfer";
  refId?: string;
  note?: string;
  userName: string;
}

export interface Lot {
  batchNo?: string;
  expiry?: Date | null;
}

const thousandth = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Takes goods from, or puts them into, the lots of a product. Goods leave the lot that expires first;
 * a sale never takes from an expired lot.
 */
async function moveLots(tx: Prisma.TransactionClient, m: Movement, lot: Lot, today: Date) {
  const where = { businessId: m.businessId, productId: m.productId, branchId: m.branchId };
  const lots = await tx.batch.findMany({ where, orderBy: [{ expiry: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }] });
  if (m.quantity > 0) {
    // Without a lot named (a return or a void), back into the one that goes out next.
    const known = lot.batchNo || lot.expiry
      ? lots.find((b) => b.batchNo === (lot.batchNo ?? "") && b.expiry?.getTime() === lot.expiry?.getTime())
      : (lots.find((b) => !b.expiry || b.expiry >= today) ?? lots[0]);
    if (known) await tx.batch.update({ where: { id: known.id }, data: { quantity: { increment: m.quantity } } });
    else await tx.batch.create({ data: { ...where, batchNo: lot.batchNo ?? "", expiry: lot.expiry ?? null, quantity: m.quantity } });
    return;
  }
  // Expired goods are written off from the expired lots, which come first anyway.
  const usable = m.type === "sale" ? lots.filter((b) => !b.expiry || b.expiry >= today) : lots;
  let left = -m.quantity;
  for (const b of usable) {
    if (left <= 0) break;
    const take = Math.min(left, b.quantity.toNumber());
    if (take <= 0) continue;
    await tx.batch.update({ where: { id: b.id }, data: { quantity: { decrement: take } } });
    left = thousandth(left - take);
  }
  if (left > 0 && m.type === "sale" && lots.some((b) => b.quantity.toNumber() > 0 && b.expiry && b.expiry < today)) {
    const p = await tx.product.findUniqueOrThrow({ where: { id: m.productId }, select: { name: true } });
    throw new HttpError(409, `Only expired stock of ${p.name} is left`);
  }
}

/**
 * The only way stock changes: the count and the record of why move together.
 * Products whose stock isn't counted are left alone. With `floor`, stock may not drop below zero.
 */
export async function moveStock(tx: Prisma.TransactionClient, m: Movement, floor = false, lot: Lot = {}) {
  if (!m.quantity) return;
  const where = { id: m.productId, businessId: m.businessId, trackStock: true };
  const guarded = floor && m.quantity < 0;
  const short = (name: string, left: number) => new HttpError(409, `Not enough stock of ${name} (${left} left)`);
  const { count } = await tx.product.updateMany({
    // The condition and the change are one statement, so two tills can't both take the last one.
    where: { ...where, ...(guarded && !m.branchId ? { stock: { gte: -m.quantity } } : {}) },
    data: { stock: { increment: m.quantity } },
  });
  if (!count) {
    const found = guarded ? await tx.product.findFirst({ where, select: { name: true, stock: true } }) : null;
    if (found) throw short(found.name, found.stock.toNumber());
    return;
  }
  if (m.branchId) {
    const key = { branchId: m.branchId, productId: m.productId };
    await tx.branchStock.upsert({ where: { branchId_productId: key }, create: key, update: {} });
    const moved = await tx.branchStock.updateMany({ where: { ...key, ...(guarded ? { quantity: { gte: -m.quantity } } : {}) }, data: { quantity: { increment: m.quantity } } });
    if (!moved.count) {
      const at = await tx.branchStock.findUniqueOrThrow({ where: { branchId_productId: key }, include: { product: { select: { name: true } } } });
      throw short(at.product.name, at.quantity.toNumber());
    }
  }
  const product = await tx.product.findUniqueOrThrow({ where: { id: m.productId }, select: { batchTracked: true } });
  if (product.batchTracked) await moveLots(tx, m, lot, new Date(new Date().toISOString().slice(0, 10)));
  await tx.stockMovement.create({ data: m });
}

/** For what is sold or comes back: a bundle moves the stock of the things inside it. */
export async function moveSold(tx: Prisma.TransactionClient, m: Movement, floor = false) {
  const parts = await tx.bundleItem.findMany({ where: { bundleId: m.productId } });
  if (!parts.length) return moveStock(tx, m, floor);
  for (const part of parts) await moveStock(tx, { ...m, productId: part.productId, quantity: thousandth(part.quantity.toNumber() * m.quantity) }, floor);
}
