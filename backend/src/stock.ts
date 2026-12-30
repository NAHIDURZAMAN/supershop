import { HttpError } from "./http.js";
import type { Prisma } from "./generated/prisma/client.js";

export interface Movement {
  businessId: string;
  productId: string;
  /** Positive in, negative out. */
  quantity: number;
  type: "opening" | "purchase" | "sale" | "void" | "return" | "purchase_return" | "adjustment" | "damaged" | "expired";
  refId?: string;
  note?: string;
  userName: string;
}

/**
 * The only way stock changes: the count and the record of why move together.
 * Products whose stock isn't counted are left alone. With `floor`, stock may not drop below zero.
 */
export async function moveStock(tx: Prisma.TransactionClient, m: Movement, floor = false) {
  if (!m.quantity) return;
  const where = { id: m.productId, businessId: m.businessId, trackStock: true };
  const { count } = await tx.product.updateMany({
    // The condition and the change are one statement, so two tills can't both take the last one.
    where: { ...where, ...(floor && m.quantity < 0 ? { stock: { gte: -m.quantity } } : {}) },
    data: { stock: { increment: m.quantity } },
  });
  if (!count) {
    const short = floor ? await tx.product.findFirst({ where, select: { name: true, stock: true } }) : null;
    if (short) throw new HttpError(409, `Not enough stock of ${short.name} (${short.stock.toNumber()} left)`);
    return;
  }
  await tx.stockMovement.create({ data: m });
}
