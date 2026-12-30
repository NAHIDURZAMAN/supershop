/** Figures for the dashboard and reports, all worked out from the records. */
import { Router } from "express";
import { need, sessionOf } from "./auth.js";
import { day, dayText, inBranch, num, period, todayFor } from "./common.js";
import { prisma } from "./db.js";
import type { Business } from "./generated/prisma/client.js";
import { ok } from "./http.js";

const round = (n: number) => Math.round(n * 1000) / 1000;

/** Adds rows up by a key. */
function group<T>(rows: T[], key: (r: T) => string, values: (r: T) => Record<string, number>) {
  const out = new Map<string, Record<string, number>>();
  for (const row of rows) {
    const sum = out.get(key(row)) ?? {};
    for (const [k, v] of Object.entries(values(row))) sum[k] = round((sum[k] ?? 0) + v);
    out.set(key(row), sum);
  }
  return [...out].map(([name, sum]) => ({ name, ...sum })) as ({ name: string } & Record<string, number>)[];
}

async function report(business: Business, from: string, to: string, branch: { branchId?: string }) {
  const businessId = business.id;
  const date = { gte: day(from), lte: day(to) };
  const [sales, returns, payments, expenses, products] = await Promise.all([
    prisma.sale.findMany({ where: { businessId, ...branch, date, voidedAt: null }, include: { items: { include: { product: { select: { categoryId: true, parent: { select: { categoryId: true } } } } } }, cashier: { select: { name: true } } } }),
    prisma.saleReturn.findMany({ where: { businessId, date, ...(branch.branchId && { sale: branch }) } }),
    prisma.payment.findMany({ where: { businessId, ...branch, date } }),
    prisma.expense.findMany({ where: { businessId, ...branch, date, voidedAt: null } }),
    prisma.category.findMany({ where: { businessId } }),
  ]);
  const categoryOf = (id: string | null | undefined) => products.find((c) => c.id === id)?.name ?? "—";
  const items = sales.flatMap((s) => s.items);
  const sum = <T>(rows: T[], value: (r: T) => number) => round(rows.reduce((t, r) => t + value(r), 0));

  const total = sum(sales, (s) => num(s.total));
  const tax = sum(sales, (s) => num(s.tax));
  const returned = sum(returns, (r) => num(r.amount));
  const cost = round(sum(items, (i) => num(i.unitCost) * num(i.quantity)) - sum(returns, (r) => num(r.cost)));
  const spent = sum(expenses, (e) => num(e.amount));
  const net = round(total - tax - returned);
  return {
    summary: {
      sales: total,
      memos: sales.length,
      discount: sum(sales, (s) => num(s.discount) + s.items.reduce((t, i) => t + num(i.discount), 0)),
      tax,
      returns: returned,
      newDue: sum(sales, (s) => num(s.due)),
      cost,
      expenses: spent,
      grossProfit: round(net - cost),
      netProfit: round(net - cost - spent),
      /** Sold lines with no cost recorded make the profit look better than it is. */
      linesWithoutCost: items.filter((i) => !num(i.unitCost)).length,
    },
    byDay: group(sales, (s) => dayText(s.date), (s) => ({ sales: num(s.total), memos: 1 })).sort((a, b) => a.name.localeCompare(b.name)),
    byMethod: group(payments.filter((p) => p.kind !== "purchase"), (p) => p.method, (p) => ({ amount: num(p.amount) })),
    byCashier: group(sales, (s) => s.cashier.name, (s) => ({ sales: num(s.total), memos: 1 })),
    byCategory: group(items, (i) => categoryOf(i.product?.categoryId ?? i.product?.parent?.categoryId), (i) => ({ quantity: num(i.quantity), sales: num(i.subtotal) })),
    products: group(items, (i) => i.name, (i) => ({ quantity: num(i.quantity), sales: num(i.subtotal), cost: num(i.unitCost) * num(i.quantity) })).sort((a, b) => b.sales - a.sales),
    expenses: group(expenses, (e) => e.category, (e) => ({ amount: num(e.amount) })).sort((a, b) => b.amount - a.amount),
  };
}

const addDays = (date: string, days: number) => dayText(new Date(day(date).getTime() + days * 86_400_000));

export const reportRoutes = Router();
reportRoutes.use(need("reports.view"));

reportRoutes.get("/", async (req, res) => {
  const { from, to } = period(req);
  ok(res, { from, to, ...(await report(sessionOf(req).business, from, to, inBranch(req))) });
});

reportRoutes.get("/dashboard", async (req, res) => {
  const { business } = sessionOf(req);
  const businessId = business.id;
  const today = todayFor(business);
  const [month, stocked, customers, dues, recent] = await Promise.all([
    report(business, addDays(today, -29), today, inBranch(req)),
    prisma.product.findMany({ where: { businessId, deletedAt: null, variants: { none: {} } }, include: { branchStock: true, parent: { select: { name: true } }, lines: { where: { sale: { ...inBranch(req), date: { gte: day(addDays(today, -29)) }, voidedAt: null } }, take: 1, select: { id: true } } } }),
    prisma.customer.count({ where: { businessId } }),
    prisma.sale.aggregate({ where: { businessId, ...inBranch(req), voidedAt: null }, _sum: { due: true } }),
    prisma.auditLog.findMany({ where: { businessId }, orderBy: { createdAt: "desc" }, take: 8 }),
  ]);
  const named = (p: (typeof stocked)[number]) => (p.parent ? `${p.parent.name} - ${p.variant}` : p.name);
  const { viewBranch } = sessionOf(req);
  const tracked = stocked.filter((p) => p.trackStock).map((p) => (viewBranch ? { ...p, stock: p.branchStock.find((b) => b.branchId === viewBranch)?.quantity ?? p.stock.mul(0) } : p));
  const soon = await prisma.batch.findMany({ where: { businessId, ...inBranch(req), quantity: { gt: 0 }, expiry: { lte: day(addDays(today, 30)) }, product: { deletedAt: null } }, include: { product: { select: { name: true } } }, orderBy: { expiry: "asc" }, take: 20 });
  const sales = (since: string) => round(month.byDay.filter((d) => d.name >= since).reduce((t, d) => t + d.sales, 0));
  const todayRow = month.byDay.find((d) => d.name === today);
  ok(res, {
    today: { sales: todayRow?.sales ?? 0, memos: todayRow?.memos ?? 0 },
    week: sales(addDays(today, -6)),
    month: month.summary,
    trend: Array.from({ length: 14 }, (_, i) => addDays(today, i - 13)).map((date) => ({ date, sales: month.byDay.find((d) => d.name === date)?.sales ?? 0 })),
    top: [...month.products].sort((a, b) => b.quantity - a.quantity).slice(0, 6),
    methods: month.byMethod,
    lowStock: tracked.filter((p) => num(p.stock) <= num(p.minStock)).map((p) => ({ name: named(p), stock: num(p.stock) })).slice(0, 20),
    slow: stocked.filter((p) => p.active && !p.lines.length).map(named).slice(0, 10),
    expiring: soon.map((b) => ({ name: b.product.name, batchNo: b.batchNo, expiry: dayText(b.expiry!), quantity: num(b.quantity) })),
    products: stocked.length,
    customers,
    stockValue: round(tracked.reduce((t, p) => t + Math.max(num(p.stock), 0) * num(p.costPrice), 0)),
    due: num(dues._sum.due),
    activity: recent.map((a) => ({ userName: a.userName, action: a.action, detail: a.detail, createdAt: a.createdAt })),
  });
});
