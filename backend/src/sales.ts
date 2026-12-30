import { Router } from "express";
import { z } from "zod";
import { adminOnly, userOf } from "./auth.js";
import { prisma } from "./db.js";
import type { Prisma } from "./generated/prisma/client.js";
import { HttpError, ok, parse } from "./http.js";
import { dhakaDate, toPaisa, totals } from "./money.js";

const money = z.number().nonnegative().max(9_999_999).refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, "Amounts can have at most 2 decimals");

const saleSchema = z
  .object({
    clientKey: z.uuid(),
    items: z
      .array(z.object({ id: z.uuid(), quantity: z.number().int().min(1).max(9999) }).strict())
      .min(1, "Add at least one food")
      .max(200)
      .refine((items) => new Set(items.map((i) => i.id)).size === items.length, "Each food can be listed once"),
    /** The total the cashier saw: refused if a price has changed since. */
    total: money,
    discount: money,
    method: z.enum(["CASH", "BKASH", "NAGAD", "CARD"]),
    received: money,
    customerName: z.string().trim().max(80).default(""),
    customerPhone: z.string().trim().max(30).default(""),
  })
  .strict();

const include = { items: { orderBy: { position: "asc" } }, cashier: { select: { name: true } } } satisfies Prisma.SaleInclude;

const present = (s: Prisma.SaleGetPayload<{ include: typeof include }>) => ({
  id: s.id,
  memoNo: s.memoNo,
  date: s.date.toISOString().slice(0, 10),
  createdAt: s.createdAt,
  customerName: s.customerName,
  customerPhone: s.customerPhone,
  subtotal: s.subtotal.toNumber(),
  discount: s.discount.toNumber(),
  total: s.total.toNumber(),
  method: s.method,
  received: s.received.toNumber(),
  change: s.change.toNumber(),
  cashier: s.cashier.name,
  voidedAt: s.voidedAt,
  voidReason: s.voidReason,
  items: s.items.map((i) => ({ name: i.name, unitPrice: i.unitPrice.toNumber(), quantity: i.quantity, subtotal: i.subtotal.toNumber() })),
});

export const salesRoutes = Router();

salesRoutes.post("/", async (req, res) => {
  const input = parse(saleSchema, req.body);
  const repeated = await prisma.sale.findUnique({ where: { clientKey: input.clientKey }, include });
  if (repeated) return void ok(res, present(repeated));

  const quantities = new Map(input.items.map((i) => [i.id, i.quantity]));
  const foods = await prisma.foodItem.findMany({
    where: { id: { in: [...quantities.keys()] }, active: true, deletedAt: null },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
  // Prices come from the menu, never from the browser.
  const lines = foods.map((f) => ({ foodId: f.id, name: f.name, unitPrice: f.unitPrice.toNumber(), quantity: quantities.get(f.id)! }));
  const bill = totals(lines, input.discount, input.received);
  if (foods.length !== input.items.length || toPaisa(bill.total) !== toPaisa(input.total)) {
    throw new HttpError(409, "The menu has just changed. Check the bill and try again.");
  }
  if (bill.total < 0) throw new HttpError(422, "The discount is more than the bill.");
  const received = input.method === "CASH" ? input.received : bill.total;
  if (toPaisa(received) < toPaisa(bill.total)) throw new HttpError(422, "The amount received is less than the total.");

  const sale = await prisma.sale.create({
    data: {
      clientKey: input.clientKey,
      date: new Date(`${dhakaDate()}T00:00:00Z`),
      customerName: input.customerName,
      customerPhone: input.customerPhone,
      subtotal: bill.subtotal,
      discount: input.discount,
      total: bill.total,
      method: input.method,
      received,
      change: (toPaisa(received) - toPaisa(bill.total)) / 100,
      cashierId: userOf(req).id,
      items: { create: lines.map((l, position) => ({ ...l, position, subtotal: (toPaisa(l.unitPrice) * l.quantity) / 100 })) },
    },
    include,
  });
  ok(res, present(sale), 201);
});

/** Memos of a period, newest first. Cashiers see their own memos of today only. */
salesRoutes.get("/", async (req, res) => {
  const user = userOf(req);
  const today = dhakaDate();
  const q = parse(z.object({ from: z.iso.date().default(today), to: z.iso.date().default(today) }), req.query);
  const own = user.role !== "ADMIN";
  const [from, to] = own ? [today, today] : [q.from, q.to];
  const sales = await prisma.sale.findMany({
    where: { date: { gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) }, ...(own && { cashierId: user.id }) },
    orderBy: { memoNo: "desc" },
    include,
  });
  ok(res, { today, sales: sales.map(present) });
});

/** A wrong memo stays on record, marked void, and no longer counts. */
salesRoutes.post("/:id/void", adminOnly, async (req, res) => {
  const id = parse(z.uuid(), req.params.id);
  const { reason } = parse(z.object({ reason: z.string().trim().min(1, "Give a reason").max(200) }), req.body);
  const { count } = await prisma.sale.updateMany({ where: { id, voidedAt: null }, data: { voidedAt: new Date(), voidReason: reason, voidedById: userOf(req).id } });
  if (!count) throw new HttpError(409, "This memo is already void or doesn't exist.");
  ok(res, present(await prisma.sale.findUniqueOrThrow({ where: { id }, include })));
});
