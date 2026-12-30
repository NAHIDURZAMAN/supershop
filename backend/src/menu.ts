import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { open, unlink } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Router, type Request } from "express";
import multer from "multer";
import { z } from "zod";
import { adminOnly, userOf } from "./auth.js";
import { prisma } from "./db.js";
import type { FoodItem } from "./generated/prisma/client.js";
import { HttpError, ok, parse } from "./http.js";

export const uploadsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../uploads");
mkdirSync(uploadsDir, { recursive: true });

export const CATEGORIES = ["cakes", "drinks", "snacks", "meals", "fruits"] as const;

const fields = {
  name: z
    .string()
    .transform((s) => s.trim().replace(/\s+/g, " "))
    .pipe(z.string().max(100, "The food name can have up to 100 characters").regex(/\p{L}/u, "The food name needs at least one letter")),
  unitPrice: z
    .number("Enter the unit price")
    .positive("The price must be more than 0")
    .max(99_999.99, "The price can be up to 99,999.99")
    .refine((p) => Math.abs(p * 100 - Math.round(p * 100)) < 1e-6, "The price can have at most 2 decimals"),
  nameEn: z.string().trim().max(200),
  category: z.enum(CATEGORIES, "Choose a category"),
  icon: z.string().regex(/^[a-z0-9-]{1,40}$/, "Unknown picture"),
  active: z.boolean(),
};
const createSchema = z.object({ ...fields, nameEn: fields.nameEn.default(""), active: fields.active.default(true) }).strict();
const updateSchema = z.object(fields).partial().strict();

const present = (i: FoodItem) => ({
  id: i.id,
  name: i.name,
  nameEn: i.nameEn,
  category: i.category,
  unitPrice: i.unitPrice.toNumber(),
  icon: i.icon,
  imageUrl: i.imageUrl,
  active: i.active,
});

/** Same food however it was typed: letter case and the two Unicode spellings of some Bengali letters. */
export const nameKeyOf = (name: string) => name.normalize("NFC").toLowerCase();

async function uniqueName<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (err) {
    if ((err as { code?: string }).code === "P2002") throw new HttpError(409, "That food is already on the menu.");
    throw err;
  }
}

async function find(req: Request) {
  const id = parse(z.uuid(), req.params.id);
  const item = await prisma.foodItem.findFirst({ where: { id, deletedAt: null } });
  if (!item) throw new HttpError(404, "Food not found");
  return item;
}

const removeFile = (url: string | null) => (url ? unlink(path.join(uploadsDir, path.basename(url))).catch(() => undefined) : undefined);

const TYPES: Record<string, { ext: string; magic: string }> = {
  "image/png": { ext: ".png", magic: "89504e470d0a1a0a" },
  "image/jpeg": { ext: ".jpg", magic: "ffd8ff" },
  "image/gif": { ext: ".gif", magic: "47494638" },
  "image/webp": { ext: ".webp", magic: "52494646" },
};
/** No SVG: it could carry script. The bytes are checked too. */
const upload = multer({
  storage: multer.diskStorage({
    destination: uploadsDir,
    filename: (_req, file, cb) => cb(null, randomUUID() + (TYPES[file.mimetype]?.ext ?? "")),
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => cb(null, file.mimetype in TYPES),
}).single("image");

async function isImage(file: Express.Multer.File) {
  const handle = await open(file.path, "r");
  try {
    const { buffer } = await handle.read(Buffer.alloc(12), 0, 12, 0);
    return buffer.toString("hex").startsWith(TYPES[file.mimetype].magic);
  } finally {
    await handle.close();
  }
}

export const menuRoutes = Router();

/** Cashiers get the active foods; admins may ask for all of them. */
menuRoutes.get("/", async (req, res) => {
  const all = req.query.manage === "true" && userOf(req).role === "ADMIN";
  const items = await prisma.foodItem.findMany({
    where: { deletedAt: null, ...(all ? {} : { active: true }) },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
  ok(res, items.map(present));
});

menuRoutes.post("/", adminOnly, async (req, res) => {
  const input = parse(createSchema, req.body);
  const last = await prisma.foodItem.aggregate({ _max: { sortOrder: true } });
  const item = await uniqueName(() => prisma.foodItem.create({ data: { ...input, nameKey: nameKeyOf(input.name), sortOrder: (last._max.sortOrder ?? 0) + 1 } }));
  ok(res, present(item), 201);
});

menuRoutes.patch("/:id", adminOnly, async (req, res) => {
  const input = parse(updateSchema, req.body);
  const { id } = await find(req);
  const item = await uniqueName(() => prisma.foodItem.update({ where: { id }, data: { ...input, ...(input.name && { nameKey: nameKeyOf(input.name) }) } }));
  ok(res, present(item));
});

/** A food that was sold is only hidden, so old memos keep their picture. */
menuRoutes.delete("/:id", adminOnly, async (req, res) => {
  const item = await find(req);
  if (await prisma.saleItem.count({ where: { foodId: item.id } })) {
    await prisma.foodItem.update({ where: { id: item.id }, data: { deletedAt: new Date(), active: false, nameKey: null } });
  } else {
    await prisma.foodItem.delete({ where: { id: item.id } });
    await removeFile(item.imageUrl);
  }
  ok(res, { deleted: true });
});

menuRoutes.post("/:id/image", adminOnly, upload, async (req, res) => {
  const { file } = req;
  try {
    const before = await find(req);
    if (!file || !(await isImage(file))) throw new HttpError(400, "Choose a PNG, JPG, WebP or GIF image (max 5 MB)");
    const item = await prisma.foodItem.update({ where: { id: before.id }, data: { imageUrl: `/uploads/${file.filename}` } });
    await removeFile(before.imageUrl);
    ok(res, present(item));
  } catch (err) {
    if (file) await unlink(file.path).catch(() => undefined);
    throw err;
  }
});

menuRoutes.delete("/:id/image", adminOnly, async (req, res) => {
  const before = await find(req);
  const item = await prisma.foodItem.update({ where: { id: before.id }, data: { imageUrl: null } });
  await removeFile(before.imageUrl);
  ok(res, present(item));
});
