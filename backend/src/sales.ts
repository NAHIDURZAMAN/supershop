import { createHash } from "node:crypto";
import { Router, type Response } from "express";
import { z } from "zod";
import { can, need, sessionOf } from "./auth.js";
import { prisma } from "./db.js";
import type { Prisma } from "./generated/prisma/client.js";
import { HttpError, ok, parse } from "./http.js";
import { dateIn, toMinor, totals } from "./money.js";

const amount = z.number().nonnegative().max(999_999_999);

const saleSchema = z
  .object({
    clientKey: z.uuid(),
    items: z
      .array(z.object({ id: z.uuid(), quantity: z.number().int().min(1).max(9999) }).strict())
      .min(1, "Add at least one product")
      .max(200)
      .refine((items) => new Set(items.map((i) => i.id)).size === items.length, "Each product can be listed once"),
    /** The total the cashier saw: refused if a price or the tax has changed since. */
    total: amount,
    discount: amount.default(0),
    methodId: z.uuid("Choose a payment method"),
    received: amount,
    customerName: z.string().trim().max(80).default(""),
    customerPhone: z.string().trim().max(30).default(""),
  })
  .strict();

const include = { items: { orderBy: { position: "asc" } }, cashier: { select: { name: true } } } satisfies Prisma.SaleInclude;
type SaleRow = Prisma.SaleGetPayload<{ include: typeof include }>;

const present = (s: SaleRow) => ({
  id: s.id,
  memoNo: s.memoNo,
  date: s.date.toISOString().slice(0, 10),
  createdAt: s.createdAt,
  customerName: s.customerName,
  customerPhone: s.customerPhone,
  subtotal: s.subtotal.toNumber(),
  discount: s.discount.toNumber(),
  taxName: s.taxName,
  taxRate: s.taxRate.toNumber(),
  taxInclusive: s.taxInclusive,
  tax: s.tax.toNumber(),
  total: s.total.toNumber(),
  method: s.method,
  isCash: s.isCash,
  received: s.received.toNumber(),
  change: s.change.toNumber(),
  cashier: s.cashier.name,
  voidedAt: s.voidedAt,
  voidReason: s.voidReason,
  items: s.items.map((i) => ({ name: i.name, unitPrice: i.unitPrice.toNumber(), quantity: i.quantity, subtotal: i.subtotal.toNumber() })),
});

export const salesRoutes = Router();

salesRoutes.post("/", need("sales.create"), async (req, res) => {
  const input = parse(saleSchema, req.body);
  const { business, user } = sessionOf(req);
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
    ok(out, present(sale));
    return true;
  };
  if (await repeated(res)) return;

  if (input.discount > 0 && (!has("discounts") || !can(req, "sales.discount"))) throw new HttpError(403, "You can't give a discount");
  const method = await prisma.paymentMethod.findFirst({ where: { id: input.methodId, businessId, active: true } });
  if (!method) throw new HttpError(409, "That payment method is no longer available.");

  const quantities = new Map(input.items.map((i) => [i.id, i.quantity]));
  const products = await prisma.product.findMany({
    where: { id: { in: [...quantities.keys()] }, businessId, active: true, deletedAt: null },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
  // Prices and tax come from the server, never from the browser.
  const lines = products.map((p) => ({ productId: p.id, name: p.name, unitPrice: p.unitPrice.toNumber(), quantity: quantities.get(p.id)! }));
  const { decimals } = business;
  const taxRate = has("tax") ? business.taxRate.toNumber() : 0;
  const bill = totals({ lines, discount: input.discount, taxRate, taxInclusive: business.taxInclusive, decimals });
  const minor = (n: number) => toMinor(n, decimals);
  if (products.length !== input.items.length || minor(bill.total) !== minor(input.total)) {
    throw new HttpError(409, "Prices have just changed. Check the bill and try again.");
  }
  if (minor(input.discount) > minor(bill.subtotal)) throw new HttpError(422, "The discount is more than the bill.");
  const received = method.isCash ? input.received : bill.total;
  if (minor(received) < minor(bill.total)) throw new HttpError(422, "The amount received is less than the total.");

  try {
    const sale = await prisma.$transaction(async (tx) => {
      // Locks the business row until the sale is in, so memo numbers follow on without gaps.
      const { nextMemoNo } = await tx.business.update({ where: { id: businessId }, data: { nextMemoNo: { increment: 1 } }, select: { nextMemoNo: true } });
      return tx.sale.create({
        data: {
          businessId,
          memoNo: nextMemoNo - 1,
          clientKey: input.clientKey,
          requestHash: hash,
          date: new Date(`${dateIn(business.timeZone)}T00:00:00Z`),
          customerName: has("customers") ? input.customerName : "",
          customerPhone: has("customers") ? input.customerPhone : "",
          subtotal: bill.subtotal,
          discount: input.discount,
          taxName: taxRate ? business.taxName : "",
          taxRate,
          taxInclusive: business.taxInclusive,
          tax: bill.tax,
          total: bill.total,
          method: method.name,
          isCash: method.isCash,
          received,
          change: (minor(received) - minor(bill.total)) / 10 ** decimals,
          cashierId: user.id,
          items: { create: lines.map((l, position) => ({ ...l, position, subtotal: (minor(l.unitPrice) * l.quantity) / 10 ** decimals })) },
        },
        include,
      });
    });
    ok(res, present(sale), 201);
  } catch (err) {
    // The same request arrived twice at once: the other one saved it.
    if ((err as { code?: string }).code === "P2002" && (await repeated(res))) return;
    throw err;
  }
});

/** Memos of a period, newest first. Without "view all", only one's own memos of today. */
salesRoutes.get("/", async (req, res) => {
  const { business, user } = sessionOf(req);
  const today = dateIn(business.timeZone);
  const q = parse(z.object({ from: z.iso.date().optional(), to: z.iso.date().optional() }), req.query);
  const own = !can(req, "sales.view_all");
  // One date alone means: from it until today, or (for "to") just that day.
  const from = own ? today : (q.from ?? q.to ?? today);
  const to = own ? today : (q.to ?? today);
  const sales = await prisma.sale.findMany({
    where: { businessId: business.id, date: { gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) }, ...(own && { cashierId: user.id }) },
    orderBy: { memoNo: "desc" },
    include,
  });
  ok(res, { today, sales: sales.map(present) });
});

/** A wrong memo stays on record, marked void, and no longer counts. */
salesRoutes.post("/:id/void", need("sales.void"), async (req, res) => {
  const id = parse(z.uuid("Not found"), req.params.id);
  const { reason } = parse(z.object({ reason: z.string().trim().min(1, "Give a reason").max(200) }), req.body);
  const { business, user } = sessionOf(req);
  const where = { id, businessId: business.id };
  const { count } = await prisma.sale.updateMany({ where: { ...where, voidedAt: null }, data: { voidedAt: new Date(), voidReason: reason, voidedById: user.id } });
  if (!count) throw new HttpError(409, "This memo is already void or doesn't exist.");
  ok(res, present(await prisma.sale.findFirstOrThrow({ where, include })));
});
