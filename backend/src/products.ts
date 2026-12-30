import { Router, type Request } from "express";
import { z } from "zod";
import { can, need, sessionOf } from "./auth.js";
import { prisma } from "./db.js";
import type { Product } from "./generated/prisma/client.js";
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
  })
  .strict();
const updateSchema = z.object(fields).partial().strict();

const present = (p: Product) => ({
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

const TAKEN = "That product is already listed.";

export const productRoutes = Router();

/** The till gets the active products; with ?manage=true, those who manage products get all. */
productRoutes.get("/", async (req, res) => {
  const all = req.query.manage === "true" && can(req, "products.manage");
  const products = await prisma.product.findMany({
    where: { businessId: sessionOf(req).business.id, deletedAt: null, ...(all ? {} : { active: true }) },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
  ok(res, products.map(present));
});

productRoutes.post("/", need("products.manage"), async (req, res) => {
  const input = parse(createSchema, req.body);
  await check(req, input);
  const businessId = sessionOf(req).business.id;
  const last = await prisma.product.aggregate({ where: { businessId }, _max: { sortOrder: true } });
  const product = await unique(TAKEN, () =>
    prisma.product.create({ data: { ...input, businessId, nameKey: nameKeyOf(input.name), sortOrder: (last._max.sortOrder ?? 0) + 1 } }),
  );
  ok(res, present(product), 201);
});

productRoutes.patch("/:id", need("products.manage"), async (req, res) => {
  const input = parse(updateSchema, req.body);
  const { id } = await find(req);
  await check(req, input);
  const product = await unique(TAKEN, () => prisma.product.update({ where: { id }, data: { ...input, ...(input.name && { nameKey: nameKeyOf(input.name) }) } }));
  ok(res, present(product));
});

/** A product that was sold is only hidden, so old memos stay linked. */
productRoutes.delete("/:id", need("products.manage"), async (req, res) => {
  const product = await find(req);
  if (await prisma.saleItem.count({ where: { productId: product.id } })) {
    await prisma.product.update({ where: { id: product.id }, data: { deletedAt: new Date(), active: false, nameKey: null } });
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
