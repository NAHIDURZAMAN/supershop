/** Expenses and the cash drawer. */
import { Router } from "express";
import { z } from "zod";
import { need, sessionOf } from "./auth.js";
import { amount, audit, day, dayText, idOf, inBranch, isoDate, methodFor, money, num, period, text, todayFor } from "./common.js";
import { prisma } from "./db.js";
import type { Expense, Shift } from "./generated/prisma/client.js";
import { HttpError, ok, parse } from "./http.js";

const presentExpense = (e: Expense) => ({ id: e.id, category: e.category, amount: num(e.amount), method: e.method, note: e.note, date: dayText(e.date), userName: e.userName, voided: !!e.voidedAt });

export const expenseRoutes = Router();
expenseRoutes.use(need("expenses.manage"));

expenseRoutes.get("/", async (req, res) => {
  const { from, to } = period(req);
  const businessId = sessionOf(req).business.id;
  const [list, used] = await Promise.all([
    prisma.expense.findMany({ where: { businessId, ...inBranch(req), date: { gte: day(from), lte: day(to) } }, orderBy: [{ date: "desc" }, { createdAt: "desc" }] }),
    prisma.expense.findMany({ where: { businessId }, distinct: ["category"], select: { category: true }, take: 100 }),
  ]);
  ok(res, { expenses: list.map(presentExpense), categories: used.map((u) => u.category).sort() });
});
expenseRoutes.post("/", async (req, res) => {
  const input = parse(z.object({ category: text(40).min(1, "Enter what it was for"), amount: amount.positive("Enter the amount"), methodId: z.uuid("Choose a payment method"), note: text(300).default(""), date: isoDate.optional() }), req.body);
  const { business, user } = sessionOf(req);
  const method = await methodFor(req, input.methodId);
  const date = input.date ?? todayFor(business);
  if (date > todayFor(business)) throw new HttpError(422, "The date can't be in the future.");
  const made = await prisma.expense.create({
    data: { businessId: business.id, branchId: sessionOf(req).branchId, category: input.category, amount: money(business, input.amount), note: input.note, date: day(date), method: method.name, isCash: method.isCash, userId: user.id, userName: user.name },
  });
  ok(res, presentExpense(made), 201);
});
/** A wrong expense is struck through, not erased. */
expenseRoutes.post("/:id/void", async (req, res) => {
  const where = { id: idOf(req.params.id), businessId: sessionOf(req).business.id };
  const { count } = await prisma.expense.updateMany({ where: { ...where, voidedAt: null }, data: { voidedAt: new Date() } });
  if (!count) throw new HttpError(409, "Already removed.");
  const e = await prisma.expense.findFirstOrThrow({ where });
  await audit(req, "expense.void", `${e.category}: ${num(e.amount)}`);
  ok(res, null);
});

/** What the drawer should hold: the float, plus cash in and out by this person since opening. */
async function expectedCash(shift: Shift) {
  const where = { businessId: shift.businessId, userId: shift.userId, isCash: true, createdAt: { gte: shift.openedAt, ...(shift.closedAt && { lte: shift.closedAt }) } };
  const [payments, expenses] = await Promise.all([
    prisma.payment.aggregate({ where, _sum: { amount: true } }),
    prisma.expense.aggregate({ where: { ...where, voidedAt: null }, _sum: { amount: true } }),
  ]);
  return num(shift.openingCash) + num(payments._sum.amount) - num(expenses._sum.amount);
}
const presentShift = (s: Shift, expected: number) => ({
  id: s.id, userName: s.userName, openedAt: s.openedAt, openingCash: num(s.openingCash), closedAt: s.closedAt,
  expectedCash: Math.round(expected * 1000) / 1000, countedCash: s.countedCash === null ? null : num(s.countedCash), note: s.note,
});

export const shiftRoutes = Router();
shiftRoutes.use(need("sales.create"));

const openShift = (businessId: string, userId: string) => prisma.shift.findFirst({ where: { businessId, userId, closedAt: null } });

/** One's own open shift, and past ones (everyone's for those who see reports). */
shiftRoutes.get("/", async (req, res) => {
  const { business, user, permissions } = sessionOf(req);
  const mine = await openShift(business.id, user.id);
  const past = await prisma.shift.findMany({ where: { businessId: business.id, closedAt: { not: null }, ...(!permissions.includes("reports.view") && { userId: user.id }) }, orderBy: { openedAt: "desc" }, take: 60 });
  ok(res, { current: mine && presentShift(mine, await expectedCash(mine)), past: past.map((s) => presentShift(s, num(s.expectedCash))) });
});
shiftRoutes.post("/open", async (req, res) => {
  const { openingCash } = parse(z.object({ openingCash: amount }), req.body);
  const { business, user } = sessionOf(req);
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${user.id}))`;
    if (await tx.shift.count({ where: { userId: user.id, closedAt: null } })) throw new HttpError(409, "Your shift is already open.");
    await tx.shift.create({ data: { businessId: business.id, branchId: sessionOf(req).branchId, userId: user.id, userName: user.name, openingCash: money(business, openingCash) } });
  });
  ok(res, null, 201);
});
shiftRoutes.post("/close", async (req, res) => {
  const input = parse(z.object({ countedCash: amount, note: text(300).default("") }), req.body);
  const { business, user } = sessionOf(req);
  const shift = await openShift(business.id, user.id);
  if (!shift) throw new HttpError(409, "No shift is open.");
  const closedAt = new Date();
  const expected = money(business, await expectedCash({ ...shift, closedAt }));
  const { count } = await prisma.shift.updateMany({ where: { id: shift.id, closedAt: null }, data: { closedAt, expectedCash: expected, countedCash: money(business, input.countedCash), note: input.note } });
  if (!count) throw new HttpError(409, "No shift is open.");
  await audit(req, "shift.close", `expected ${expected}, counted ${input.countedCash}`);
  ok(res, null);
});
