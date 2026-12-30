import { Router } from "express";
import { z } from "zod";
import { need, sessionOf } from "./auth.js";
import { prisma } from "./db.js";
import type { Business } from "./generated/prisma/client.js";
import { HttpError, ok, parse, unique } from "./http.js";
import { MODULES } from "./presets.js";
import { acceptImage, removeUpload, uploadImage } from "./uploads.js";

const text = (max = 200) => z.string().trim().max(max);
const validTimeZone = (zone: string) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};

export const profileFields = {
  name: text().min(1, "Enter the business name"),
  type: text(30),
  description: text(1000),
  address: text(),
  city: text(80),
  country: text(80),
  postalCode: text(20),
  phone: text(60),
  email: z.union([z.email("Check the email address"), z.literal("")]),
  website: text(),
  registrationNo: text(80),
  taxId: text(80),
  openingHours: text(),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Use a 3-letter currency code, such as BDT"),
  currencySymbol: text(6).min(1, "Enter the currency symbol"),
  decimals: z.union([z.literal(0), z.literal(2), z.literal(3)]),
  language: z.enum(["en", "bn"]),
  numberLocale: z.enum(["en-IN", "en-US", "de-DE", "fr-FR", "bn-BD", "ar-EG"]),
  timeZone: z.string().max(60).refine(validTimeZone, "Unknown time zone"),
  dateFormat: z.enum(["dd MMM yyyy", "dd/MM/yyyy", "MM/dd/yyyy", "yyyy-MM-dd"]),
  hour12: z.boolean(),
  units: z.array(text(20).min(1)).max(50).transform((list) => [...new Set(list)]),
  modules: z.array(z.enum(MODULES)).transform((list) => [...new Set(list)]),
  taxName: text(20).min(1, "Enter the tax name"),
  taxRate: z.number().min(0).max(100),
  taxInclusive: z.boolean(),
  receiptTitle: text(40),
  receiptFooter: text(),
  receiptWidth: z.union([z.literal(58), z.literal(80), z.literal(210)]),
  receiptShowCashier: z.boolean(),
  brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Pick a colour"),
  allowNegativeStock: z.boolean(),
  loyaltyEarn: z.number().min(0).max(1000),
  loyaltyValue: z.number().min(0).max(1000),
  tables: z.array(text(20).min(1)).max(200).transform((list) => [...new Set(list)]),
};

const attribute = z
  .object({
    label: text(40).min(1, "Enter the field name"),
    type: z.enum(["text", "number", "date", "choice"]),
    options: z.array(text(40).min(1)).max(100).default([]),
  })
  .refine((a) => a.type !== "choice" || a.options.length > 0, "A choice field needs at least one choice");

export async function presentBusiness(business: Business) {
  const where = { businessId: business.id };
  const orderBy = { position: "asc" } as const;
  const [categories, attributes, paymentMethods, sales, branches] = await Promise.all([

    prisma.category.findMany({ where, orderBy, select: { id: true, name: true } }),
    prisma.attribute.findMany({ where, orderBy, select: { id: true, label: true, type: true, options: true } }),
    prisma.paymentMethod.findMany({ where, orderBy, select: { id: true, name: true, isCash: true, active: true, accountNo: true, accountName: true, instructions: true, qrUrl: true, showOnReceipt: true } }),
    prisma.sale.count({ where }),
    prisma.branch.findMany({ where, orderBy: { createdAt: "asc" }, select: { id: true, name: true, address: true, phone: true, active: true } }),
  ]);
  const { nextMemoNo: _n, nextPurchaseNo: _p, createdAt: _c, taxRate, ...rest } = business;
  const { loyaltyEarn, loyaltyValue, ...plain } = rest;
  return { ...plain, taxRate: taxRate.toNumber(), loyaltyEarn: loyaltyEarn.toNumber(), loyaltyValue: loyaltyValue.toNumber(), categories, attributes, paymentMethods, branches, hasSales: sales > 0 };
}

const nextPosition = async (find: Promise<{ _max: { position: number | null } }>) => ((await find)._max.position ?? 0) + 1;

export const businessRoutes = Router();

/** Everything a signed-in user needs to draw the app and the memo. */
businessRoutes.get("/", async (req, res) => ok(res, await presentBusiness(sessionOf(req).business)));

businessRoutes.patch("/", need("settings.manage"), async (req, res) => {
  const input = parse(z.object(profileFields).partial().strict(), req.body);
  const { business } = sessionOf(req);
  const money = (input.currency && input.currency !== business.currency) || (input.decimals !== undefined && input.decimals !== business.decimals);
  if (money && (await prisma.sale.count({ where: { businessId: business.id } }))) {
    throw new HttpError(422, "The currency and its decimals can't change once sales exist.");
  }
  const updated = await prisma.business.update({ where: { id: business.id }, data: input });
  if (updated.modules.includes("branches") && !business.modules.includes("branches")) await openBranches(business.id);
  ok(res, await presentBusiness(updated));
});

businessRoutes.post("/logo", need("settings.manage"), uploadImage, async (req, res) => {
  const { business } = sessionOf(req);
  const logoUrl = await acceptImage(req.file);
  const updated = await prisma.business.update({ where: { id: business.id }, data: { logoUrl } });
  await removeUpload(business.logoUrl);
  ok(res, await presentBusiness(updated));
});
businessRoutes.delete("/logo", need("settings.manage"), async (req, res) => {
  const { business } = sessionOf(req);
  const updated = await prisma.business.update({ where: { id: business.id }, data: { logoUrl: null } });
  await removeUpload(business.logoUrl);
  ok(res, await presentBusiness(updated));
});

// ── Categories, product fields and payment methods ──────────────────
// Each is looked up by id AND business, so one business can never touch another's.

const idOf = (value: unknown) => parse(z.uuid("Not found"), value);
const missing = () => new HttpError(404, "Not found");

businessRoutes.post("/categories", need("products.manage"), async (req, res) => {
  const { name } = parse(z.object({ name: text(40).min(1, "Enter the category name") }), req.body);
  const businessId = sessionOf(req).business.id;
  const position = await nextPosition(prisma.category.aggregate({ where: { businessId }, _max: { position: true } }));
  ok(res, await unique("That category exists already.", () => prisma.category.create({ data: { businessId, name, position } })), 201);
});
businessRoutes.patch("/categories/:id", need("products.manage"), async (req, res) => {
  const { name } = parse(z.object({ name: text(40).min(1, "Enter the category name") }), req.body);
  const where = { id: idOf(req.params.id), businessId: sessionOf(req).business.id };
  const { count } = await unique("That category exists already.", () => prisma.category.updateMany({ where, data: { name } }));
  if (!count) throw missing();
  ok(res, null);
});
businessRoutes.delete("/categories/:id", need("products.manage"), async (req, res) => {
  const { count } = await prisma.category.deleteMany({ where: { id: idOf(req.params.id), businessId: sessionOf(req).business.id } });
  if (!count) throw missing();
  ok(res, null);
});

businessRoutes.post("/attributes", need("settings.manage"), async (req, res) => {
  const input = parse(attribute, req.body);
  const businessId = sessionOf(req).business.id;
  const position = await nextPosition(prisma.attribute.aggregate({ where: { businessId }, _max: { position: true } }));
  ok(res, await unique("That field exists already.", () => prisma.attribute.create({ data: { ...input, businessId, position } })), 201);
});
businessRoutes.delete("/attributes/:id", need("settings.manage"), async (req, res) => {
  const { count } = await prisma.attribute.deleteMany({ where: { id: idOf(req.params.id), businessId: sessionOf(req).business.id } });
  if (!count) throw missing();
  ok(res, null);
});

const methodFields = {
  name: text(30).min(1, "Enter the method name"),
  isCash: z.boolean(),
  active: z.boolean(),
  accountNo: text(60),
  accountName: text(80),
  instructions: text(200),
  showOnReceipt: z.boolean(),
};

businessRoutes.post("/payment-methods", need("settings.manage"), async (req, res) => {
  const input = parse(z.object(methodFields).partial().required({ name: true }).strict(), req.body);
  const businessId = sessionOf(req).business.id;
  const position = await nextPosition(prisma.paymentMethod.aggregate({ where: { businessId }, _max: { position: true } }));
  ok(res, await unique("That method exists already.", () => prisma.paymentMethod.create({ data: { ...input, businessId, position }, select: { id: true } })), 201);
});
/** The till needs at least one way to be paid. */
async function keepOneActive(businessId: string, id: string) {
  if (!(await prisma.paymentMethod.count({ where: { businessId, active: true, id: { not: id } } }))) {
    throw new HttpError(422, "Keep at least one payment method switched on.");
  }
}
businessRoutes.patch("/payment-methods/:id", need("settings.manage"), async (req, res) => {
  const input = parse(z.object(methodFields).partial().strict(), req.body);
  const id = idOf(req.params.id);
  const businessId = sessionOf(req).business.id;
  if (input.active === false) await keepOneActive(businessId, id);
  const { count } = await unique("That method exists already.", () => prisma.paymentMethod.updateMany({ where: { id, businessId }, data: input }));
  if (!count) throw missing();
  ok(res, null);
});
businessRoutes.delete("/payment-methods/:id", need("settings.manage"), async (req, res) => {
  const id = idOf(req.params.id);
  const businessId = sessionOf(req).business.id;
  await keepOneActive(businessId, id);
  const method = await prisma.paymentMethod.findFirst({ where: { id, businessId } });
  if (!method) throw missing();
  await prisma.paymentMethod.delete({ where: { id } });
  await removeUpload(method.qrUrl);
  ok(res, null);
});

/** The shop's own QR code picture for a payment method. */
async function setQr(businessId: string, id: string, qrUrl: string | null) {
  const method = await prisma.paymentMethod.findFirst({ where: { id, businessId } });
  if (!method) {
    await removeUpload(qrUrl);
    throw missing();
  }
  await prisma.paymentMethod.update({ where: { id }, data: { qrUrl } });
  await removeUpload(method.qrUrl);
}
businessRoutes.post("/payment-methods/:id/qr", need("settings.manage"), uploadImage, async (req, res) => {
  await setQr(sessionOf(req).business.id, idOf(req.params.id), await acceptImage(req.file));
  ok(res, null);
});
businessRoutes.delete("/payment-methods/:id/qr", need("settings.manage"), async (req, res) => {
  await setQr(sessionOf(req).business.id, idOf(req.params.id), null);
  ok(res, null);
});

// ── Branches ────────────────────────────────────────────────────────
/** Makes sure there is a first branch, holding whatever stock no other branch holds. */
async function openBranches(businessId: string) {
  await prisma.$transaction(async (tx) => {
    const main = (await tx.branch.findFirst({ where: { businessId }, orderBy: { createdAt: "asc" } })) ?? (await tx.branch.create({ data: { businessId, name: "Main branch" } }));
    await tx.$executeRaw`
      INSERT INTO "BranchStock" ("branchId", "productId", "quantity")
      SELECT ${main.id}, p."id", p."stock" - COALESCE((SELECT SUM(b."quantity") FROM "BranchStock" b WHERE b."productId" = p."id" AND b."branchId" <> ${main.id}), 0)
      FROM "Product" p WHERE p."businessId" = ${businessId}
      ON CONFLICT ("branchId", "productId") DO UPDATE SET "quantity" = EXCLUDED."quantity"`;
    await tx.batch.updateMany({ where: { businessId, branchId: null }, data: { branchId: main.id } });
  });
}

const branch = z.object({ name: text(60).min(1, "Enter the branch name"), address: text(200).default(""), phone: text(40).default(""), active: z.boolean().default(true) });
businessRoutes.post("/branches", need("settings.manage"), async (req, res) => {
  const data = { ...parse(branch, req.body), businessId: sessionOf(req).business.id };
  ok(res, await unique("That branch exists already.", () => prisma.branch.create({ data })), 201);
});
/** Branches are switched off, never deleted: their records stay. */
businessRoutes.patch("/branches/:id", need("settings.manage"), async (req, res) => {
  const data = parse(branch, req.body);
  const id = idOf(req.params.id);
  const businessId = sessionOf(req).business.id;
  if (!data.active && !(await prisma.branch.count({ where: { businessId, active: true, id: { not: id } } }))) throw new HttpError(422, "Keep at least one branch open.");
  const { count } = await unique("That branch exists already.", () => prisma.branch.updateMany({ where: { id, businessId }, data }));
  if (!count) throw missing();
  ok(res, null);
});
