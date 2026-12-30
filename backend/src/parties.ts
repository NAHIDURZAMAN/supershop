/** Customers and suppliers: who they are, and who owes what. */
import { Router, type Request } from "express";
import { z } from "zod";
import { need, sessionOf } from "./auth.js";
import { amount, day, dayText, idOf, methodFor, money, num, text, todayFor } from "./common.js";
import { prisma } from "./db.js";
import { HttpError, ok, parse, unique } from "./http.js";
import { presentPurchase, purchaseInclude } from "./purchases.js";

const contact = z
  .object({
    name: text(100).min(1, "Enter the name"),
    phone: text(30).default(""),
    email: z.union([z.email("Check the email address"), z.literal("")]).default(""),
    address: text(200).default(""),
    notes: text(1000).default(""),
  })
  .strict();
/** Customers can also have a price level and a standing discount. */
const customerFields = contact.extend({ wholesale: z.boolean().optional(), discountPercent: z.number().min(0).max(100).optional() }).strict();
const payment = z.object({ methodId: z.uuid("Choose a payment method"), amount: amount.positive("Enter the amount"), reference: text(60).default("") });

export const customerRoutes = Router();
const businessId = (req: Request) => sessionOf(req).business.id;

/** The till searches here, so anyone who sells may read names and phones. */
customerRoutes.get("/", async (req, res) => {
  const where = { businessId: businessId(req) };
  const [list, sums] = await Promise.all([
    prisma.customer.findMany({ where, orderBy: { name: "asc" }, take: 2000 }),
    prisma.sale.groupBy({ by: ["customerId"], where: { ...where, voidedAt: null, customerId: { not: null } }, _sum: { total: true, due: true }, _count: true }),
  ]);
  ok(res, list.map(({ businessId: _b, ...c }) => {
    const s = sums.find((x) => x.customerId === c.id);
    return { ...c, discountPercent: num(c.discountPercent), purchases: num(s?._sum.total), due: num(s?._sum.due), memos: s?._count ?? 0 };
  }));
});
customerRoutes.post("/", need("customers.manage"), async (req, res) => {
  const made = await prisma.customer.create({ data: { ...parse(customerFields, req.body), businessId: businessId(req) } });
  ok(res, made, 201);
});
customerRoutes.patch("/:id", need("customers.manage"), async (req, res) => {
  const { count } = await prisma.customer.updateMany({ where: { id: idOf(req.params.id), businessId: businessId(req) }, data: parse(customerFields, req.body) });
  if (!count) throw new HttpError(404, "Customer not found");
  ok(res, null);
});
customerRoutes.get("/:id", need("customers.manage"), async (req, res) => {
  const customer = await prisma.customer.findFirst({ where: { id: idOf(req.params.id), businessId: businessId(req) } });
  if (!customer) throw new HttpError(404, "Customer not found");
  const [sales, payments] = await Promise.all([
    prisma.sale.findMany({ where: { customerId: customer.id }, orderBy: { memoNo: "desc" }, take: 200 }),
    prisma.payment.findMany({ where: { customerId: customer.id }, orderBy: { createdAt: "desc" }, take: 200 }),
  ]);
  ok(res, {
    sales: sales.map((s) => ({ id: s.id, memoNo: s.memoNo, date: dayText(s.date), total: num(s.total), due: s.voidedAt ? 0 : num(s.due), voided: !!s.voidedAt })),
    payments: payments.map((p) => ({ date: dayText(p.date), kind: p.kind, method: p.method, amount: num(p.amount) })),
  });
});
/** Money received on account: pays the oldest dues first. */
customerRoutes.post("/:id/pay", need("customers.manage"), async (req, res) => {
  const input = parse(payment, req.body);
  const { business, user } = sessionOf(req);
  const id = idOf(req.params.id);
  const method = await methodFor(req, input.methodId);
  await prisma.$transaction(async (tx) => {
    // Two people taking money from the same customer take turns.
    const { count } = await tx.customer.updateMany({ where: { id, businessId: business.id }, data: { businessId: business.id } });
    if (!count) throw new HttpError(404, "Customer not found");
    const open = await tx.sale.findMany({ where: { customerId: id, voidedAt: null, due: { gt: 0 } }, orderBy: { memoNo: "asc" } });
    let left = money(business, input.amount);
    if (left > money(business, open.reduce((s, x) => s + num(x.due), 0))) throw new HttpError(422, "That is more than is due.");
    for (const sale of open) {
      const part = Math.min(left, num(sale.due));
      if (part <= 0) break;
      await tx.sale.update({ where: { id: sale.id }, data: { due: { decrement: part }, paid: { increment: part } } });
      await tx.payment.create({
        data: { businessId: business.id, branchId: sessionOf(req).branchId, kind: "due", amount: part, method: method.name, isCash: method.isCash, reference: input.reference, date: day(todayFor(business)), userId: user.id, saleId: sale.id, customerId: id },
      });
      left = money(business, left - part);
    }
  });
  ok(res, null);
});

export const supplierRoutes = Router();
supplierRoutes.use(need("purchases.manage"));
const TAKEN = "That supplier is already listed.";

supplierRoutes.get("/", async (req, res) => {
  const where = { businessId: businessId(req) };
  const [list, sums] = await Promise.all([
    prisma.supplier.findMany({ where, orderBy: { name: "asc" } }),
    prisma.purchase.groupBy({ by: ["supplierId"], where: { ...where, status: "received" }, _sum: { total: true, paid: true } }),
  ]);
  ok(res, list.map(({ businessId: _b, ...s }) => {
    const sum = sums.find((x) => x.supplierId === s.id)?._sum;
    return { ...s, purchases: num(sum?.total), due: money(sessionOf(req).business, num(sum?.total) - num(sum?.paid)) };
  }));
});
supplierRoutes.post("/", async (req, res) => {
  const data = { ...parse(contact, req.body), businessId: businessId(req) };
  ok(res, await unique(TAKEN, () => prisma.supplier.create({ data })), 201);
});
supplierRoutes.patch("/:id", async (req, res) => {
  const data = parse(contact, req.body);
  const { count } = await unique(TAKEN, () => prisma.supplier.updateMany({ where: { id: idOf(req.params.id), businessId: businessId(req) }, data }));
  if (!count) throw new HttpError(404, "Supplier not found");
  ok(res, null);
});
supplierRoutes.get("/:id", async (req, res) => {
  const list = await prisma.purchase.findMany({ where: { supplierId: idOf(req.params.id), businessId: businessId(req) }, include: purchaseInclude, orderBy: { number: "desc" } });
  ok(res, list.map(presentPurchase));
});
