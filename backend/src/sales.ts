import { createHash } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { can, need, sessionOf } from "./auth.js";
import { amount, audit, day, dayText, idOf, inBranch, methodFor, money, num, period, quantity, text, todayFor } from "./common.js";
import { prisma } from "./db.js";
import type { Prisma } from "./generated/prisma/client.js";
import { HttpError, ok, parse } from "./http.js";
import { dateIn, lineMinor, toMinor, totals } from "./money.js";
import { moveSold, moveStock } from "./stock.js";

const saleSchema = z
  .object({
    clientKey: z.uuid(),
    items: z
      .array(z.object({ id: z.uuid(), quantity, price: amount.optional(), discount: amount.default(0), serials: z.array(text(60).min(1)).max(100).default([]) }).strict())
      .min(1, "Add at least one product")
      .max(200)
      .refine((items) => new Set(items.map((i) => i.id)).size === items.length, "Each product can be listed once"),
    /** The total the cashier saw: refused if a price or the tax has changed since. */
    total: amount,
    discount: amount.default(0),
    /** What the customer hands over. Less than the total leaves a due. */
    payments: z.array(z.object({ methodId: z.uuid("Choose a payment method"), amount, reference: text(60).default("") }).strict()).max(6),
    customerId: z.uuid().nullable().default(null),
    customerName: text(80).default(""),
    customerPhone: text(30).default(""),
    /** A held memo or quotation that this sale completes. */
    heldId: z.uuid().nullable().default(null),
    tableName: text(20).default(""),
    prescription: text(200).default(""),
    usePoints: z.number().int().min(0).max(10_000_000).default(0),
    /** When a sale made while the server was out of reach really happened. */
    soldAt: z.iso.datetime().optional(),
  })
  .strict();

const include = {
  items: { orderBy: { position: "asc" } },
  cashier: { select: { name: true } },
  payments: { orderBy: { createdAt: "asc" } },
  returns: { orderBy: { createdAt: "asc" } },
} satisfies Prisma.SaleInclude;
type SaleRow = Prisma.SaleGetPayload<{ include: typeof include }>;

export const presentSale = (s: SaleRow) => ({
  id: s.id,
  memoNo: s.memoNo,
  date: dayText(s.date),
  createdAt: s.createdAt,
  customerId: s.customerId,
  customerName: s.customerName,
  customerPhone: s.customerPhone,
  subtotal: num(s.subtotal),
  discount: num(s.discount),
  taxName: s.taxName,
  taxRate: num(s.taxRate),
  taxInclusive: s.taxInclusive,
  tableName: s.tableName,
  prescription: s.prescription,
  pointsEarned: s.pointsEarned,
  pointsUsed: s.pointsUsed,
  tax: num(s.tax),
  total: num(s.total),
  method: s.method,
  received: num(s.received),
  change: num(s.change),
  paid: num(s.paid),
  due: s.voidedAt ? 0 : num(s.due),
  cashier: s.cashier.name,
  voidedAt: s.voidedAt,
  voidReason: s.voidReason,
  items: s.items.map((i) => ({
    id: i.id,
    name: i.name,
    unitPrice: num(i.unitPrice),
    quantity: num(i.quantity),
    discount: num(i.discount),
    subtotal: num(i.subtotal),
    returned: num(i.returned),
    serials: i.serials,
    warrantyUntil: i.warrantyUntil ? dayText(i.warrantyUntil) : null,
  })),
  payments: s.payments.map((p) => ({ kind: p.kind, method: p.method, amount: num(p.amount), reference: p.reference, createdAt: p.createdAt })),
  returns: s.returns.map((r) => ({ amount: num(r.amount), refunded: num(r.refunded), reason: r.reason, userName: r.userName, createdAt: r.createdAt })),
});

/** One memo of this business; without "view all", only one's own. */
async function findSale(req: Request) {
  const { business, user } = sessionOf(req);
  const own = !can(req, "sales.view_all") && !can(req, "sales.refund");
  const sale = await prisma.sale.findFirst({ where: { id: idOf(req.params.id), businessId: business.id, ...(own && { cashierId: user.id }) }, include });
  if (!sale) throw new HttpError(404, "Memo not found");
  return sale;
}

export const salesRoutes = Router();

salesRoutes.post("/", need("sales.create"), async (req, res) => {
  const input = parse(saleSchema, req.body);
  const { business, user, branchId } = sessionOf(req);
  const businessId = business.id;
  const has = (module: string) => business.modules.includes(module);
  const hash = createHash("sha256")
    .update(JSON.stringify({ ...input, clientKey: 0, items: [...input.items].sort((a, b) => a.id.localeCompare(b.id)) }))
    .digest("hex");

  /** The memo this key already made. Only the very same request gets it back. */
  const repeated = async (out: Response) => {
    const sale = await prisma.sale.findUnique({ where: { businessId_clientKey: { businessId, clientKey: input.clientKey } }, include });
    if (!sale) return false;
    if (sale.requestHash !== hash || sale.cashierId !== user.id) {
      throw new HttpError(409, `This cart was already saved as memo #${sale.memoNo}, before your last changes. Check it under Sales before selling again.`, "ALREADY_SAVED");
    }
    ok(out, presentSale(sale));
    return true;
  };
  if (await repeated(res)) return;

  const discounting = input.discount > 0 || input.items.some((i) => i.discount > 0);
  if (discounting && (!has("discounts") || !can(req, "sales.discount"))) throw new HttpError(403, "You can't give a discount");

  const asked = new Map(input.items.map((i) => [i.id, i]));
  const products = await prisma.product.findMany({
    where: { id: { in: [...asked.keys()] }, businessId, active: true, deletedAt: null },
    include: { parent: { select: { name: true } }, parts: { include: { product: { select: { costPrice: true } } } } },
  });
  if (products.length !== input.items.length) throw new HttpError(409, "A product in this memo is no longer sold. Check the bill and try again.");
  const { decimals } = business;
  const minor = (n: number) => toMinor(n, decimals);

  const customer = input.customerId ? await prisma.customer.findFirst({ where: { id: input.customerId, businessId } }) : null;
  if (input.customerId && !customer) throw new HttpError(422, "Choose the customer again");
  const now = new Date();
  const at = input.soldAt ? new Date(input.soldAt) : now;
  if (at.getTime() > now.getTime() + 300_000 || now.getTime() - at.getTime() > 7 * 86_400_000) throw new HttpError(422, "The sale's time is too far off. Check this computer's clock.");
  if (has("prescriptions") && products.some((p) => p.needsPrescription) && !input.prescription) throw new HttpError(422, "Enter the prescription details");
  const today = day(dateIn(business.timeZone, at));

  // In the order they were picked. Prices and tax come from the server, unless this person may change prices.
  const lines = input.items.map((item) => {
    const p = products.find((x) => x.id === item.id)!;
    const name = p.parent ? `${p.parent.name} - ${p.variant}` : p.name;
    if (!p.weighed && !Number.isInteger(item.quantity)) throw new HttpError(422, `${name} is sold in whole numbers`);
    const listed = customer?.wholesale && num(p.wholesalePrice) > 0 ? num(p.wholesalePrice) : num(p.unitPrice);
    if (item.price !== undefined && minor(item.price) !== minor(listed) && !can(req, "sales.price")) throw new HttpError(403, "You can't change prices");
    const serials = has("serials") && p.serialTracked ? item.serials : [];
    if (has("serials") && p.serialTracked && (serials.length !== item.quantity || new Set(serials).size !== serials.length)) {
      throw new HttpError(422, `Enter one serial number for each ${name}`);
    }
    const warrantyUntil = p.warrantyMonths ? new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + p.warrantyMonths, today.getUTCDate())) : null;
    const unitCost = p.parts.length ? money(business, p.parts.reduce((s, x) => s + num(x.quantity) * num(x.product.costPrice), 0)) : num(p.costPrice);
    const line = { productId: p.id, name, unitPrice: item.price ?? listed, quantity: item.quantity, discount: item.discount, unitCost, serials, warrantyUntil };
    if (lineMinor(line, decimals) < 0) throw new HttpError(422, `The discount on ${name} is more than its price`);
    return line;
  });
  const taxRate = has("tax") ? num(business.taxRate) : 0;
  const gross = lines.reduce((s, l) => s + lineMinor(l, decimals), 0);
  if (minor(input.discount) > gross) throw new HttpError(422, "The discount is more than the bill.");
  // The customer's standing discount, then their points, come off after the discount given by hand.
  const standing = customer ? Math.round(((gross - minor(input.discount)) * num(customer.discountPercent)) / 100) : 0;
  let pointsUsed = 0;
  let pointsOff = 0;
  if (input.usePoints) {
    const worth = num(business.loyaltyValue);
    if (!has("loyalty") || !customer || input.usePoints > customer.points || worth <= 0) throw new HttpError(422, "Those points aren't available");
    const room = gross - minor(input.discount) - standing;
    pointsUsed = Math.min(input.usePoints, Math.ceil(room / minor(worth)));
    pointsOff = Math.min(minor(pointsUsed * worth), room);
  }
  const discount = (minor(input.discount) + standing + pointsOff) / 10 ** decimals;
  const bill = totals({ lines, discount, taxRate, taxInclusive: business.taxInclusive, decimals });
  if (minor(bill.total) !== minor(input.total)) throw new HttpError(409, "Prices have just changed. Check the bill and try again.");
  const pointsEarned = has("loyalty") && customer ? Math.floor((bill.total / 100) * num(business.loyaltyEarn)) : 0;
  const serialled = lines.filter((l) => l.serials.length);
  for (const l of serialled) {
    const used = await prisma.saleItem.findFirst({ where: { productId: l.productId, serials: { hasSome: l.serials }, returned: 0, sale: { voidedAt: null } }, include: { sale: { select: { memoNo: true } } } });
    if (used) throw new HttpError(422, `A serial number of ${l.name} was already sold on memo #${used.sale.memoNo}`);
  }

  // Cash may be more than is owed (change is given); other methods may not.
  const tendered: ((typeof input.payments)[number] & { method: Awaited<ReturnType<typeof methodFor>> })[] = [];
  for (const p of input.payments) if (p.amount > 0) tendered.push({ ...p, method: await methodFor(req, p.methodId) });
  const sum = (list: { amount: number }[]) => list.reduce((s, p) => s + minor(p.amount), 0);
  const received = sum(tendered);
  const total = minor(bill.total);
  if (sum(tendered.filter((p) => !p.method.isCash)) > total) throw new HttpError(422, "Only cash can be more than the total.");
  const change = Math.max(received - total, 0);
  const due = Math.max(total - received, 0);

  if (due && !(has("customers") && customer)) throw new HttpError(422, "The amount received is less than the total. Choose a customer to leave a due.");

  const unit = 10 ** decimals;
  // Change comes out of the cash.
  let back = change;
  const payments = tendered.map((p) => {
    const off = p.method.isCash ? Math.min(back, minor(p.amount)) : 0;
    back -= off;
    return {
      businessId, kind: "sale", amount: (minor(p.amount) - off) / unit, method: p.method.name, isCash: p.method.isCash,
      reference: p.reference, date: today, userId: user.id, customerId: customer?.id, branchId, createdAt: at,
    };
  });

  try {
    const sale = await prisma.$transaction(async (tx) => {
      // Locks the business row until the sale is in, so memo numbers follow on without gaps.
      const { nextMemoNo } = await tx.business.update({ where: { id: businessId }, data: { nextMemoNo: { increment: 1 } }, select: { nextMemoNo: true } });
      const made = await tx.sale.create({
        data: {
          businessId,
          memoNo: nextMemoNo - 1,
          clientKey: input.clientKey,
          requestHash: hash,
          date: today,
          customerId: customer?.id,
          customerName: customer?.name ?? (has("customers") ? input.customerName : ""),
          customerPhone: customer?.phone ?? (has("customers") ? input.customerPhone : ""),
          subtotal: bill.subtotal,
          discount,
          branchId,
          createdAt: at,
          tableName: input.tableName,
          prescription: input.prescription,
          pointsEarned,
          pointsUsed,
          taxName: taxRate ? business.taxName : "",
          taxRate,
          taxInclusive: business.taxInclusive,
          tax: bill.tax,
          total: bill.total,
          method: [...new Set(tendered.map((p) => p.method.name))].join(" + ") || "Due",
          isCash: tendered.some((p) => p.method.isCash),
          received: received / unit,
          change: change / unit,
          paid: (total - due) / unit,
          due: due / unit,
          cashierId: user.id,
          items: { create: lines.map((l, position) => ({ ...l, position, subtotal: lineMinor(l, decimals) / unit })) },
          payments: { create: payments.filter((p) => p.amount > 0).map(({ businessId: b, customerId, ...p }) => ({ ...p, business: { connect: { id: b } }, ...(customerId && { customer: { connect: { id: customerId } } }) })) },
        },
      });
      for (const line of lines) {
        await moveSold(tx, { businessId, branchId, productId: line.productId, quantity: -line.quantity, type: "sale", refId: made.id, note: `#${made.memoNo}`, userName: user.name }, !business.allowNegativeStock);
      }
      if (pointsEarned || pointsUsed) {
        const moved = await tx.customer.updateMany({ where: { id: customer!.id, points: { gte: pointsUsed } }, data: { points: { increment: pointsEarned - pointsUsed } } });
        if (!moved.count) throw new HttpError(422, "Those points aren't available");
      }
      if (input.heldId) await tx.heldSale.deleteMany({ where: { id: input.heldId, businessId } });
      return tx.sale.findUniqueOrThrow({ where: { id: made.id }, include });
    });
    ok(res, presentSale(sale), 201);
  } catch (err) {
    // The same request arrived twice at once: the other one saved it.
    if ((err as { code?: string }).code === "P2002" && (await repeated(res))) return;
    throw err;
  }
});

/** Memos of a period, newest first; or a search over all dates. Without "view all", only one's own memos of today. */
salesRoutes.get("/", async (req, res) => {
  const { business, user } = sessionOf(req);
  const own = !can(req, "sales.view_all");
  const dates = period(req);
  const q = own ? "" : String(req.query.q ?? "").trim().slice(0, 60);
  const dueOnly = !own && req.query.due === "true";
  const memoNo = /^#?\d{1,9}$/.test(q) ? Number(q.replace("#", "")) : null;
  const where: Prisma.SaleWhereInput = {
    businessId: business.id,
    ...inBranch(req),
    ...(own && { cashierId: user.id, date: day(dates.today) }),
    ...(!own && !q && !dueOnly && { date: { gte: day(dates.from), lte: day(dates.to) } }),
    ...(dueOnly && { due: { gt: 0 }, voidedAt: null }),
    ...(q && { OR: [{ items: { some: { serials: { has: q } } } }, ...(memoNo ? [{ memoNo }] : []), { customerName: { contains: q, mode: "insensitive" as const } }, { customerPhone: { contains: q } }] }),
  };
  const sales = await prisma.sale.findMany({ where, orderBy: { memoNo: "desc" }, include, take: 500 });
  ok(res, { today: dates.today, sales: sales.map(presentSale) });
});

salesRoutes.get("/:id", async (req, res) => ok(res, presentSale(await findSale(req))));

/** A wrong memo stays on record, marked void: its money is returned and its stock comes back. */
salesRoutes.post("/:id/void", need("sales.void"), async (req, res) => {
  const { reason } = parse(z.object({ reason: text(200).min(1, "Give a reason") }), req.body);
  const { business, user } = sessionOf(req);
  const sale = await prisma.sale.findFirst({ where: { id: idOf(req.params.id), businessId: business.id }, include });
  if (!sale || sale.voidedAt) throw new HttpError(409, "This memo is already void or doesn't exist.");
  if (sale.returns.length) throw new HttpError(422, "Goods were returned from this memo, so it can't be voided.");
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.sale.updateMany({ where: { id: sale.id, voidedAt: null, returns: { none: {} } }, data: { voidedAt: new Date(), voidReason: reason, voidedById: user.id } });
    if (!count) throw new HttpError(409, "This memo has changed. Check it again.");
    // Money already taken is shown going back out, not erased.
    for (const p of await tx.payment.findMany({ where: { saleId: sale.id } })) {
      const { id: _id, createdAt: _at, ...copy } = p;
      await tx.payment.create({ data: { ...copy, kind: "refund", amount: p.amount.negated(), date: day(todayFor(business)), userId: user.id } });
    }
    // Exactly what left the shelves comes back, bundles included.
    for (const m of await tx.stockMovement.findMany({ where: { businessId: business.id, refId: sale.id, type: "sale" } })) {
      await moveStock(tx, { businessId: business.id, branchId: m.branchId, productId: m.productId, quantity: -num(m.quantity), type: "void", refId: sale.id, note: `#${sale.memoNo}`, userName: user.name });
    }
    if (sale.customerId && (sale.pointsEarned || sale.pointsUsed)) {
      await tx.customer.update({ where: { id: sale.customerId }, data: { points: { increment: sale.pointsUsed - sale.pointsEarned } } });
    }
    await audit(req, "sale.void", `#${sale.memoNo}: ${reason}`, tx);
  });
  ok(res, presentSale(await prisma.sale.findUniqueOrThrow({ where: { id: sale.id }, include })));
});

/** Collects some or all of what is still owed on a memo. */
salesRoutes.post("/:id/pay", need("sales.create"), async (req, res) => {
  const input = parse(z.object({ methodId: z.uuid(), amount: amount.positive("Enter the amount"), reference: text(60).default("") }), req.body);
  const { business, user } = sessionOf(req);
  const sale = await findSale(req);
  const method = await methodFor(req, input.methodId);
  const value = money(business, input.amount);
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.sale.updateMany({ where: { id: sale.id, voidedAt: null, due: { gte: value } }, data: { due: { decrement: value }, paid: { increment: value } } });
    if (!count) throw new HttpError(422, "That is more than is due.");
    await tx.payment.create({
      data: { businessId: business.id, branchId: sessionOf(req).branchId, kind: "due", amount: value, method: method.name, isCash: method.isCash, reference: input.reference, date: day(todayFor(business)), userId: user.id, saleId: sale.id, customerId: sale.customerId },
    });
  });
  ok(res, presentSale(await findSale(req)));
});

/** Takes goods back. Their value first reduces what is owed; the rest is paid back. */
salesRoutes.post("/:id/return", need("sales.refund"), async (req, res) => {
  const input = parse(
    z.object({
      items: z.array(z.object({ itemId: z.uuid(), quantity })).min(1, "Choose what is returned"),
      methodId: z.uuid("Choose how the money goes back"),
      reason: text(200).min(1, "Give a reason"),
      restock: z.boolean().default(true),
    }),
    req.body,
  );
  const { business, user } = sessionOf(req);
  const sale = await findSale(req);
  if (sale.voidedAt) throw new HttpError(422, "This memo is void.");
  const method = await methodFor(req, input.methodId);
  // A line's share of the memo discount and tax goes back with it.
  const share = num(sale.subtotal) ? num(sale.total) / num(sale.subtotal) : 0;
  let value = 0;
  let cost = 0;
  const returned = input.items.map((r) => {
    const item = sale.items.find((i) => i.id === r.itemId);
    if (!item || r.quantity > num(item.quantity) - num(item.returned) + 1e-9) throw new HttpError(422, "That is more than was bought.");
    value += (num(item.subtotal) / num(item.quantity)) * r.quantity * share;
    cost += num(item.unitCost) * r.quantity;
    return { ...r, name: item.name, productId: item.productId, before: num(item.returned) };
  });
  const already = sale.returns.reduce((s, r) => s + num(r.amount), 0);
  value = money(business, Math.min(value, num(sale.total) - already));
  const offDue = Math.min(value, num(sale.due));
  const refund = money(business, value - offDue);
  const today = day(todayFor(business));
  await prisma.$transaction(async (tx) => {
    for (const r of returned) {
      // Fails if someone else returned from this line meanwhile.
      const { count } = await tx.saleItem.updateMany({ where: { id: r.itemId, returned: r.before }, data: { returned: { increment: r.quantity } } });
      if (!count) throw new HttpError(409, "This memo has changed. Check it again.");
      if (input.restock && r.productId) await moveSold(tx, { businessId: business.id, branchId: sale.branchId, productId: r.productId, quantity: r.quantity, type: "return", refId: sale.id, note: `#${sale.memoNo}`, userName: user.name });
    }
    await tx.sale.update({ where: { id: sale.id }, data: { due: { decrement: offDue } } });
    // Points earned on what came back are taken away again.
    if (sale.customerId && sale.pointsEarned && num(sale.total)) {
      const lost = Math.floor((sale.pointsEarned * value) / num(sale.total));
      if (lost) await tx.customer.update({ where: { id: sale.customerId }, data: { points: { decrement: lost } } });
    }
    await tx.saleReturn.create({
      data: { businessId: business.id, saleId: sale.id, date: today, items: returned.map(({ name, quantity: q }) => ({ name, quantity: q })), amount: value, refunded: refund, cost: money(business, cost), reason: input.reason, userName: user.name },
    });
    if (refund > 0) {
      await tx.payment.create({ data: { businessId: business.id, branchId: sale.branchId, kind: "refund", amount: -refund, method: method.name, isCash: method.isCash, date: today, userId: user.id, saleId: sale.id, customerId: sale.customerId } });
    }
    await audit(req, "sale.return", `#${sale.memoNo}: ${value} (${input.reason})`, tx);
  });
  ok(res, presentSale(await findSale(req)));
});

// ── Held memos and quotations ───────────────────────────────────────
export const heldRoutes = Router();
heldRoutes.use(need("sales.create"));

const heldSchema = z.object({
  kind: z.enum(["hold", "quote"]),
  label: text(80).default(""),
  customerId: z.uuid().nullable().default(null),
  total: amount,
  tableName: text(20).default(""),
  cart: z.object({
    items: z.array(z.object({ id: z.uuid(), name: text(200), unitPrice: amount, quantity, discount: amount.default(0) })).min(1, "Add at least one product").max(200),
    discount: amount.default(0),
  }),
});
const presentHeld = (h: Prisma.HeldSaleGetPayload<{ include: { customer: true } }>) => ({
  id: h.id, kind: h.kind, label: h.label, tableName: h.tableName, customerId: h.customerId, customerName: h.customer?.name ?? "", cart: h.cart, total: num(h.total), userName: h.userName, createdAt: h.createdAt,
});

heldRoutes.get("/", async (req, res) => {
  const list = await prisma.heldSale.findMany({ where: { businessId: sessionOf(req).business.id, ...inBranch(req) }, include: { customer: true }, orderBy: { createdAt: "desc" }, take: 200 });
  ok(res, list.map(presentHeld));
});
heldRoutes.post("/", async (req, res) => {
  const input = parse(heldSchema, req.body);
  const { business, user } = sessionOf(req);
  if (input.customerId && !(await prisma.customer.count({ where: { id: input.customerId, businessId: business.id } }))) throw new HttpError(422, "Choose the customer again");
  const made = await prisma.heldSale.create({ data: { ...input, businessId: business.id, branchId: sessionOf(req).branchId, userName: user.name }, include: { customer: true } });
  ok(res, presentHeld(made), 201);
});
heldRoutes.delete("/:id", async (req, res) => {
  const { count } = await prisma.heldSale.deleteMany({ where: { id: idOf(req.params.id), businessId: sessionOf(req).business.id } });
  if (!count) throw new HttpError(404, "Not found");
  ok(res, null);
});
