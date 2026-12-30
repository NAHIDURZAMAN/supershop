import { Router, type Request } from "express";
import { z } from "zod";
import { need, sessionOf } from "./auth.js";
import { amount, audit, day, dayText, idOf, inBranch, isoDate, methodFor, money, num, quantity, text, todayFor } from "./common.js";
import { prisma } from "./db.js";
import type { Prisma } from "./generated/prisma/client.js";
import { HttpError, ok, parse } from "./http.js";
import { moveStock } from "./stock.js";

export const purchaseInclude = { supplier: { select: { name: true } }, items: true } satisfies Prisma.PurchaseInclude;
export const presentPurchase = (p: Prisma.PurchaseGetPayload<{ include: typeof purchaseInclude }>) => ({
  id: p.id, branchId: p.branchId, number: p.number, supplierId: p.supplierId, supplier: p.supplier.name, status: p.status, date: dayText(p.date),
  reference: p.reference, note: p.note, total: num(p.total), paid: num(p.paid),
  items: p.items.map((i) => ({ id: i.id, productId: i.productId, name: i.name, quantity: num(i.quantity), unitCost: num(i.unitCost), returned: num(i.returned), batchNo: i.batchNo, expiry: i.expiry ? dayText(i.expiry) : null })),
});

const schema = z
  .object({
    supplierId: z.uuid("Choose a supplier"),
    date: isoDate,
    reference: text(60).default(""),
    note: text(500).default(""),
    status: z.enum(["ordered", "received"]),
    items: z.array(z.object({ productId: z.uuid(), quantity, unitCost: amount, batchNo: text(40).default(""), expiry: isoDate.nullable().default(null) })).min(1, "Add at least one product").max(300),
    paid: amount.default(0),
    methodId: z.uuid().optional(),
  })
  .strict();

async function find(req: Request) {
  const purchase = await prisma.purchase.findFirst({ where: { id: idOf(req.params.id), businessId: sessionOf(req).business.id }, include: purchaseInclude });
  if (!purchase) throw new HttpError(404, "Purchase not found");
  return purchase;
}

/** The goods arrive: stock goes up, and the cost is remembered for profit. */
async function receive(tx: Prisma.TransactionClient, req: Request, purchase: { id: string; number: number; branchId: string | null; items: { productId: string; quantity: Prisma.Decimal; unitCost: Prisma.Decimal; batchNo: string; expiry: Date | null }[] }) {
  const { business, user } = sessionOf(req);
  for (const item of purchase.items) {
    // Buying a product means counting it from now on.
    await tx.product.update({ where: { id: item.productId }, data: { costPrice: item.unitCost, trackStock: true } });
    await moveStock(tx, { businessId: business.id, branchId: purchase.branchId, productId: item.productId, quantity: num(item.quantity), type: "purchase", refId: purchase.id, note: `P${purchase.number}`, userName: user.name }, false, item);
  }
}

/** Money to the supplier: recorded as going out. */
async function pay(tx: Prisma.TransactionClient, req: Request, purchase: { id: string; supplierId: string }, value: number, methodId: string | undefined) {
  if (value <= 0) return;
  if (!methodId) throw new HttpError(422, "Choose a payment method");
  const { business, user } = sessionOf(req);
  const method = await methodFor(req, methodId);
  // Paying more than the total is refused by the condition.
  const [{ total }] = await tx.$queryRaw<{ total: Prisma.Decimal }[]>`SELECT "total" FROM "Purchase" WHERE "id" = ${purchase.id} FOR UPDATE`;
  const { count } = await tx.purchase.updateMany({ where: { id: purchase.id, paid: { lte: total.minus(value) } }, data: { paid: { increment: value } } });
  if (!count) throw new HttpError(422, "That is more than is due.");
  await tx.payment.create({
    data: { businessId: business.id, branchId: sessionOf(req).branchId, kind: "purchase", amount: -value, method: method.name, isCash: method.isCash, date: day(todayFor(business)), userId: user.id, purchaseId: purchase.id, supplierId: purchase.supplierId },
  });
}

export const purchaseRoutes = Router();
purchaseRoutes.use(need("purchases.manage"));

purchaseRoutes.get("/", async (req, res) => {
  const list = await prisma.purchase.findMany({ where: { businessId: sessionOf(req).business.id, ...inBranch(req) }, include: purchaseInclude, orderBy: { number: "desc" }, take: 500 });
  ok(res, list.map(presentPurchase));
});

purchaseRoutes.post("/", async (req, res) => {
  const input = parse(schema, req.body);
  const { business } = sessionOf(req);
  if (!(await prisma.supplier.count({ where: { id: input.supplierId, businessId: business.id } }))) throw new HttpError(422, "Choose a supplier");
  const ids = [...new Set(input.items.map((i) => i.productId))];
  const products = await prisma.product.findMany({ where: { id: { in: ids }, businessId: business.id, deletedAt: null, bundle: false }, include: { parent: { select: { name: true } } } });
  if (products.length !== ids.length) throw new HttpError(422, "Choose the products again");
  const items = input.items.map((i) => {
    const p = products.find((x) => x.id === i.productId)!;
    return { ...i, expiry: i.expiry ? day(i.expiry) : null, name: p.parent ? `${p.parent.name} - ${p.variant}` : p.name };
  });
  const total = money(business, items.reduce((s, i) => s + money(business, i.quantity * i.unitCost), 0));
  const made = await prisma.$transaction(async (tx) => {
    const { nextPurchaseNo } = await tx.business.update({ where: { id: business.id }, data: { nextPurchaseNo: { increment: 1 } }, select: { nextPurchaseNo: true } });
    const { items: _i, paid: _p, methodId: _m, date, ...data } = input;
    const purchase = await tx.purchase.create({
      data: { ...data, date: day(date), number: nextPurchaseNo - 1, businessId: business.id, branchId: sessionOf(req).branchId, total, items: { create: items } },
      include: purchaseInclude,
    });
    if (purchase.status === "received") await receive(tx, req, purchase);
    await pay(tx, req, purchase, money(business, input.paid), input.methodId);
    return tx.purchase.findUniqueOrThrow({ where: { id: purchase.id }, include: purchaseInclude });
  });
  ok(res, presentPurchase(made), 201);
});

purchaseRoutes.post("/:id/receive", async (req, res) => {
  const purchase = await find(req);
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.purchase.updateMany({ where: { id: purchase.id, status: "ordered" }, data: { status: "received", date: day(todayFor(sessionOf(req).business)) } });
    if (!count) throw new HttpError(409, "These goods are already received.");
    await receive(tx, req, purchase);
  });
  ok(res, presentPurchase(await find(req)));
});

purchaseRoutes.post("/:id/pay", async (req, res) => {
  const input = parse(z.object({ amount: amount.positive("Enter the amount"), methodId: z.uuid("Choose a payment method") }), req.body);
  const purchase = await find(req);
  await prisma.$transaction((tx) => pay(tx, req, purchase, money(sessionOf(req).business, input.amount), input.methodId));
  ok(res, presentPurchase(await find(req)));
});

/** Goods sent back: they leave the stock and come off what is owed. */
purchaseRoutes.post("/:id/return", async (req, res) => {
  const input = parse(z.object({ items: z.array(z.object({ itemId: z.uuid(), quantity })).min(1, "Choose what is returned") }), req.body);
  const { business, user } = sessionOf(req);
  const purchase = await find(req);
  if (purchase.status !== "received") throw new HttpError(422, "Only received goods can be returned.");
  await prisma.$transaction(async (tx) => {
    let value = 0;
    for (const r of input.items) {
      const item = purchase.items.find((i) => i.id === r.itemId);
      if (!item || r.quantity > num(item.quantity) - num(item.returned) + 1e-9) throw new HttpError(422, "That is more than was bought.");
      const { count } = await tx.purchaseItem.updateMany({ where: { id: item.id, returned: item.returned }, data: { returned: { increment: r.quantity } } });
      if (!count) throw new HttpError(409, "This purchase has changed. Check it again.");
      value += r.quantity * num(item.unitCost);
      await moveStock(tx, { businessId: business.id, branchId: purchase.branchId, productId: item.productId, quantity: -r.quantity, type: "purchase_return", refId: purchase.id, note: `P${purchase.number}`, userName: user.name });
    }
    await tx.purchase.update({ where: { id: purchase.id }, data: { total: { decrement: money(business, value) } } });
    await audit(req, "purchase.return", `P${purchase.number}: ${money(business, value)}`, tx);
  });
  ok(res, presentPurchase(await find(req)));
});

/** Only an order that hasn't arrived and isn't paid for can be cancelled. */
purchaseRoutes.delete("/:id", async (req, res) => {
  const { id, number } = await find(req);
  const { count } = await prisma.purchase.deleteMany({ where: { id, status: "ordered", paid: 0 } });
  if (!count) throw new HttpError(422, "Received or paid purchases can't be cancelled.");
  await audit(req, "purchase.cancel", `P${number}`);
  ok(res, null);
});
