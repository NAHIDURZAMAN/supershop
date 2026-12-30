import { Router, type Request } from "express";
import { z } from "zod";
import { can, need, sessionOf } from "./auth.js";
import { prisma } from "./db.js";
import type { Prisma, Product } from "./generated/prisma/client.js";
import { audit } from "./common.js";
import { moveStock } from "./stock.js";
import { HttpError, ok, parse, unique } from "./http.js";
import { acceptImage, removeUpload, uploadImage } from "./uploads.js";

const fields = {
  name: z
    .string()
    .transform((s) => s.trim().replace(/\s+/g, " "))
    .pipe(z.string().min(1, "Enter the product name").max(100, "The name can have up to 100 characters")),
  unitPrice: z.number("Enter the price").positive("The price must be more than 0").max(99_999_999),
  searchText: z.string().trim().max(200),
  categoryId: z.uuid().nullable(),
  unit: z.string().trim().max(20),
  attributes: z.record(z.string(), z.union([z.string().trim().max(200), z.number()])),
  icon: z.string().regex(/^[a-z0-9-]{0,40}$/, "Unknown picture"),
  active: z.boolean(),
  sku: z.string().trim().max(40),
  barcode: z.string().trim().max(60).transform((v) => v || null).nullable(),
  costPrice: z.number().nonnegative().max(99_999_999),
  weighed: z.boolean(),
  trackStock: z.boolean(),
  minStock: z.number().min(0).max(1_000_000),
  parentId: z.uuid().nullable(),
  variant: z.string().trim().max(60),
  wholesalePrice: z.number().nonnegative().max(99_999_999),
  packName: z.string().trim().max(20),
  packSize: z.number().min(0).max(100_000),
  serialTracked: z.boolean(),
  warrantyMonths: z.number().int().min(0).max(240),
  batchTracked: z.boolean(),
  needsPrescription: z.boolean(),
  /** The things inside a bundle; empty for an ordinary product. */
  parts: z.array(z.object({ productId: z.uuid(), quantity: z.number().positive().max(10_000) })).max(30),
};
const createSchema = z
  .object({
    ...fields,
    searchText: fields.searchText.default(""),
    categoryId: fields.categoryId.default(null),
    unit: fields.unit.default(""),
    attributes: fields.attributes.default({}),
    icon: fields.icon.default(""),
    active: fields.active.default(true),
    sku: fields.sku.default(""),
    barcode: fields.barcode.default(null),
    costPrice: fields.costPrice.default(0),
    weighed: fields.weighed.default(false),
    trackStock: fields.trackStock.default(false),
    minStock: fields.minStock.default(0),
    parentId: fields.parentId.default(null),
    variant: fields.variant.default(""),
    wholesalePrice: fields.wholesalePrice.default(0),
    packName: fields.packName.default(""),
    packSize: fields.packSize.default(0),
    serialTracked: fields.serialTracked.default(false),
    warrantyMonths: fields.warrantyMonths.default(0),
    batchTracked: fields.batchTracked.default(false),
    needsPrescription: fields.needsPrescription.default(false),
    parts: fields.parts.default([]),
    /** Lot of the opening stock. */
    batchNo: z.string().trim().max(40).default(""),
    expiry: z.iso.date().optional(),
    /** Stock on hand when the product is first entered. */
    openingStock: z.number().min(0).max(1_000_000).default(0),
  })
  .strict();
const updateSchema = z.object(fields).partial().strict();

type Row = Product & { parts?: { productId: string; quantity: Prisma.Decimal }[]; branchStock?: { quantity: Prisma.Decimal }[] };
const present = (p: Row) => ({
  id: p.id,
  name: p.name,
  searchText: p.searchText,
  categoryId: p.categoryId,
  unit: p.unit,
  unitPrice: p.unitPrice.toNumber(),
  attributes: p.attributes as Record<string, string | number>,
  icon: p.icon,
  imageUrl: p.imageUrl,
  active: p.active,
  sku: p.sku,
  barcode: p.barcode,
  costPrice: p.costPrice.toNumber(),
  weighed: p.weighed,
  trackStock: p.trackStock,
  // With a branch chosen, its own stock.
  stock: p.branchStock ? (p.branchStock[0]?.quantity.toNumber() ?? 0) : p.stock.toNumber(),
  wholesalePrice: p.wholesalePrice.toNumber(),
  packName: p.packName,
  packSize: p.packSize.toNumber(),
  serialTracked: p.serialTracked,
  warrantyMonths: p.warrantyMonths,
  batchTracked: p.batchTracked,
  bundle: p.bundle,
  needsPrescription: p.needsPrescription,
  parts: (p.parts ?? []).map((x) => ({ productId: x.productId, quantity: x.quantity.toNumber() })),
  minStock: p.minStock.toNumber(),
  parentId: p.parentId,
  variant: p.variant,
});

/** Same product however it was typed: letter case and the two Unicode spellings of some Bengali letters. */
export const nameKeyOf = (name: string) => name.normalize("NFC").toLowerCase();

/** The rules that depend on the business: its decimals, categories and own product fields. */
async function check(req: Request, input: z.output<typeof updateSchema>) {
  const { business } = sessionOf(req);
  if (input.unitPrice !== undefined) {
    const scaled = input.unitPrice * 10 ** business.decimals;
    if (Math.abs(scaled - Math.round(scaled)) > 1e-6) throw new HttpError(422, `The price can have at most ${business.decimals} decimals`);
  }
  if (input.categoryId && !(await prisma.category.count({ where: { id: input.categoryId, businessId: business.id } }))) {
    throw new HttpError(422, "Choose a category");
  }
  if (input.attributes) {
    const known = await prisma.attribute.findMany({ where: { businessId: business.id } });
    const kept: Record<string, string | number> = {};
    for (const [id, value] of Object.entries(input.attributes)) {
      const field = known.find((a) => a.id === id);
      if (!field || value === "") continue;
      const bad =
        (field.type === "number" && !Number.isFinite(Number(value))) ||
        (field.type === "date" && !z.iso.date().safeParse(value).success) ||
        (field.type === "choice" && !field.options.includes(String(value)));
      if (bad) throw new HttpError(422, `Check the value of “${field.label}”`);
      kept[id] = field.type === "number" ? Number(value) : String(value);
    }
    input.attributes = kept;
  }
}

async function find(req: Request) {
  const id = parse(z.uuid("Product not found"), req.params.id);
  const product = await prisma.product.findFirst({ where: { id, businessId: sessionOf(req).business.id, deletedAt: null } });
  if (!product) throw new HttpError(404, "Product not found");
  return product;
}

const TAKEN = "That product name or barcode is already listed.";

/** Variant names only have to differ within their product. */
const keyFor = (name: string, parentId: string | null, variant: string) => nameKeyOf(parentId ? `${parentId}:${variant}` : name);

async function checkParent(businessId: string, parentId: string | null, variant: string) {
  if (!parentId) return;
  if (!variant) throw new HttpError(422, "Name the variant, such as a size or colour");
  if (!(await prisma.product.count({ where: { id: parentId, businessId, deletedAt: null, parentId: null } }))) throw new HttpError(422, "Choose the main product again");
}

export const productRoutes = Router();

/** The till gets the active products; with ?manage=true, those who manage products get all. */
productRoutes.get("/", async (req, res) => {
  const all = req.query.manage === "true" && can(req, "products.manage");
  const products = await prisma.product.findMany({
    include: { parts: true, ...(sessionOf(req).viewBranch && { branchStock: { where: { branchId: sessionOf(req).viewBranch! } } }) },
    where: { businessId: sessionOf(req).business.id, deletedAt: null, ...(all ? {} : { active: true }) },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
  ok(res, products.map(present));
});

/** A bundle is made of this business's ordinary products; it holds no stock of its own. */
async function checkParts(businessId: string, self: string | null, parts: { productId: string }[]) {
  const ids = [...new Set(parts.map((p) => p.productId))];
  if (ids.length !== parts.length || (self && ids.includes(self))) throw new HttpError(422, "Check the things in the bundle");
  const found = await prisma.product.count({ where: { id: { in: ids }, businessId, deletedAt: null, bundle: false } });
  if (found !== ids.length) throw new HttpError(422, "Check the things in the bundle");
}

async function create(req: Request, input: z.output<typeof createSchema>, db: Prisma.TransactionClient) {
  const { business, user } = sessionOf(req);
  const businessId = business.id;
  const last = await db.product.aggregate({ where: { businessId }, _max: { sortOrder: true } });
  const { openingStock, parts, batchNo, expiry, ...data } = input;
  const bundle = parts.length > 0;
  const product = await db.product.create({
    data: { ...data, bundle, parts: { create: parts }, trackStock: !bundle && (data.trackStock || openingStock > 0 || data.batchTracked), businessId, nameKey: keyFor(data.name, data.parentId, data.variant), sortOrder: (last._max.sortOrder ?? 0) + 1 },
  });
  if (!bundle) await moveStock(db, { businessId, branchId: sessionOf(req).branchId, productId: product.id, quantity: openingStock, type: "opening", userName: user.name }, false, { batchNo, expiry: expiry ? new Date(`${expiry}T00:00:00Z`) : null });
  return db.product.findUniqueOrThrow({ where: { id: product.id }, include: { parts: true } });
}

productRoutes.post("/", need("products.manage"), async (req, res) => {
  const input = parse(createSchema, req.body);
  await check(req, input);
  await checkParent(sessionOf(req).business.id, input.parentId, input.variant);
  await checkParts(sessionOf(req).business.id, null, input.parts);
  const product = await unique(TAKEN, () => prisma.$transaction((tx) => create(req, input, tx)));
  ok(res, present(product), 201);
});

productRoutes.patch("/:id", need("products.manage"), async (req, res) => {
  const input = parse(updateSchema, req.body);
  const before = await find(req);
  await check(req, input);
  const parentId = input.parentId === undefined ? before.parentId : input.parentId;
  if (parentId === before.id) throw new HttpError(422, "A product can't be its own variant");
  if (parentId && (await prisma.product.count({ where: { parentId: before.id, deletedAt: null } }))) throw new HttpError(422, "This product has variants of its own");
  await checkParent(before.businessId, parentId, input.variant ?? before.variant);
  const nameKey = keyFor(input.name ?? before.name, parentId, input.variant ?? before.variant);
  const { parts, ...data } = input;
  if (parts) await checkParts(before.businessId, before.id, parts);
  const product = await unique(TAKEN, () =>
    prisma.product.update({
      where: { id: before.id },
      data: { ...data, nameKey, ...(parts && { bundle: parts.length > 0, parts: { deleteMany: {}, create: parts } }), ...(parts?.length && { trackStock: false }), ...(data.batchTracked && { trackStock: true }) },
      include: { parts: true },
    }),
  );
  // Stock already on the shelf becomes the first lot.
  if (data.batchTracked && !before.batchTracked && product.stock.toNumber() > 0) {
    await prisma.batch.create({ data: { businessId: before.businessId, productId: before.id, branchId: sessionOf(req).branchId, quantity: product.stock } });
  }
  if (input.unitPrice !== undefined && input.unitPrice !== before.unitPrice.toNumber()) await audit(req, "product.price", `${before.name}: ${before.unitPrice.toNumber()} -> ${input.unitPrice}`);
  ok(res, present(product));
});

/** Raises or lowers prices by a percentage, for one category or all. */
productRoutes.post("/prices", need("products.manage"), async (req, res) => {
  const input = parse(z.object({ categoryId: z.uuid().nullable(), percent: z.number().min(-90).max(500) }), req.body);
  const { business } = sessionOf(req);
  const products = await prisma.product.findMany({ where: { businessId: business.id, deletedAt: null, ...(input.categoryId && { categoryId: input.categoryId }) } });
  const unit = 10 ** business.decimals;
  await prisma.$transaction(async (tx) => {
    for (const p of products) {
      const next = Math.round(p.unitPrice.toNumber() * (1 + input.percent / 100) * unit) / unit;
      if (next > 0) await tx.product.update({ where: { id: p.id }, data: { unitPrice: next } });
    }
    await audit(req, "product.price", `${products.length} products ${input.percent}%`, tx);
  });
  ok(res, { updated: products.length });
});

/** Rows of a spreadsheet. Matched by SKU, else by name. Nothing is saved unless every row is good. */
productRoutes.post("/import", need("products.manage"), async (req, res) => {
  const number = z.union([z.literal("").transform(() => undefined), z.coerce.number().min(0)]).optional();
  const row = z.object({ name: fields.name, price: z.coerce.number().positive("The price must be more than 0"), cost: number, category: z.string().trim().max(40).optional(), sku: z.string().trim().max(40).optional(), barcode: z.string().trim().max(60).optional(), unit: z.string().trim().max(20).optional(), stock: number, minStock: number });
  const { rows } = parse(z.object({ rows: z.array(z.record(z.string(), z.string())).min(1, "The file has no rows").max(2000) }), req.body);
  const { business } = sessionOf(req);
  const errors: string[] = [];
  const good = rows.flatMap((raw, i) => {
    const r = row.safeParse(raw);
    if (r.success) return [{ ...r.data, line: i + 2 }];
    errors.push(`Line ${i + 2}: ${r.error.issues.map((x) => `${x.path.join(".")} ${x.message}`).join(", ")}`);
    return [];
  });
  if (errors.length) return void ok(res, { created: 0, updated: 0, errors: errors.slice(0, 50) });
  let created = 0;
  let updated = 0;
  await unique("Two rows use the same name or barcode. Nothing was imported.", () =>
    prisma.$transaction(
      async (tx) => {
        for (const r of good) {
          let categoryId: string | null | undefined;
          if (r.category) {
            const where = { businessId_name: { businessId: business.id, name: r.category } };
            categoryId = (await tx.category.upsert({ where, create: { businessId: business.id, name: r.category, position: 999 }, update: {} })).id;
          }
          const found = await tx.product.findFirst({
            where: { businessId: business.id, deletedAt: null, ...(r.sku ? { OR: [{ sku: r.sku }, { nameKey: nameKeyOf(r.name) }] } : { nameKey: nameKeyOf(r.name) }) },
          });
          const data = { name: r.name, unitPrice: r.price, ...(r.cost !== undefined && { costPrice: r.cost }), ...(categoryId && { categoryId }), ...(r.sku && { sku: r.sku }), ...(r.barcode && { barcode: r.barcode }), ...(r.unit && { unit: r.unit }), ...(r.minStock !== undefined && { minStock: r.minStock }) };
          if (found) {
            await tx.product.update({ where: { id: found.id }, data: { ...data, nameKey: keyFor(r.name, found.parentId, found.variant) } });
            updated++;
          } else {
            await create(req, createSchema.parse({ ...data, openingStock: r.stock ?? 0 }), tx);
            created++;
          }
        }
        await audit(req, "product.import", `${created} new, ${updated} changed`, tx);
      },
      { timeout: 120_000 },
    ),
  );
  ok(res, { created, updated, errors: [] });
});

/** A product that was sold is only hidden, so old memos stay linked. */
productRoutes.delete("/:id", need("products.manage"), async (req, res) => {
  const product = await find(req);
  const family = [product.id, ...(await prisma.product.findMany({ where: { parentId: product.id }, select: { id: true } })).map((v) => v.id)];
  const inFamily = { productId: { in: family } };
  const bundled = await prisma.bundleItem.findFirst({ where: inFamily, include: { bundle: { select: { name: true, deletedAt: true } } } });
  if (bundled && !bundled.bundle.deletedAt) throw new HttpError(422, `This is part of the bundle ${bundled.bundle.name}`);
  const used = (await prisma.saleItem.count({ where: inFamily })) + (await prisma.purchaseItem.count({ where: inFamily })) + (await prisma.stockMovement.count({ where: inFamily }));
  if (used) {
    await prisma.product.updateMany({ where: { id: { in: family } }, data: { deletedAt: new Date(), active: false, nameKey: null, barcode: null } });
  } else {
    await prisma.product.delete({ where: { id: product.id } });
    await removeUpload(product.imageUrl);
  }
  ok(res, null);
});

productRoutes.post("/:id/image", need("products.manage"), uploadImage, async (req, res) => {
  // The file is checked and removed again if the product isn't this business's.
  const imageUrl = await acceptImage(req.file);
  const before = await find(req).catch(async (err) => {
    await removeUpload(imageUrl);
    throw err;
  });
  const product = await prisma.product.update({ where: { id: before.id }, data: { imageUrl } });
  await removeUpload(before.imageUrl);
  ok(res, present(product));
});

productRoutes.delete("/:id/image", need("products.manage"), async (req, res) => {
  const before = await find(req);
  const product = await prisma.product.update({ where: { id: before.id }, data: { imageUrl: null } });
  await removeUpload(before.imageUrl);
  ok(res, present(product));
});
