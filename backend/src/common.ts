import type { Request } from "express";
import { z } from "zod";
import { sessionOf } from "./auth.js";
import { prisma } from "./db.js";
import type { Business, Prisma } from "./generated/prisma/client.js";
import { HttpError, parse } from "./http.js";
import { dateIn, toMinor } from "./money.js";

export const amount = z.number().nonnegative().max(999_999_999);
export const quantity = z
  .number()
  .positive("The quantity must be more than 0")
  .max(1_000_000)
  .refine((q) => Math.abs(q * 1000 - Math.round(q * 1000)) < 1e-6, "A quantity can have at most 3 decimals");
export const text = (max = 200) => z.string().trim().max(max);
export const isoDate = z.iso.date();
export const idOf = (value: unknown) => parse(z.uuid("Not found"), value);

/** A DATE column value. */
export const day = (date: string) => new Date(`${date}T00:00:00Z`);
export const dayText = (date: Date) => date.toISOString().slice(0, 10);
export const todayFor = (business: Business) => dateIn(business.timeZone);

/** Limits a list to the branch being looked at; everything when branches are off or "all" is chosen. */
export const inBranch = (req: Request) => {
  const { viewBranch } = sessionOf(req);
  return viewBranch ? { branchId: viewBranch } : {};
};

/** Rounds money to the business's decimals. */
export const money = (business: Business, value: number) => toMinor(value, business.decimals) / 10 ** business.decimals;
export const num = (value: Prisma.Decimal | null | undefined) => value?.toNumber() ?? 0;

export function audit(req: Request, action: string, detail: string, db: Prisma.TransactionClient = prisma) {
  const { business, user } = sessionOf(req);
  return db.auditLog.create({ data: { businessId: business.id, userName: user.name, action, detail } });
}

export async function methodFor(req: Request, id: string) {
  const method = await prisma.paymentMethod.findFirst({ where: { id, businessId: sessionOf(req).business.id, active: true } });
  if (!method) throw new HttpError(409, "That payment method is no longer available.");
  return method;
}

/** A period from the query string; without dates, today. */
export function period(req: Request) {
  const q = parse(z.object({ from: isoDate.optional(), to: isoDate.optional() }), req.query);
  const today = todayFor(sessionOf(req).business);
  return { today, from: q.from ?? q.to ?? today, to: q.to ?? today };
}
