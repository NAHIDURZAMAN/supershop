import { Router } from "express";
import { z } from "zod";
import { need, sessionOf } from "./auth.js";
import { audit, inBranch, num, text } from "./common.js";
import { prisma } from "./db.js";
import { HttpError, ok, parse } from "./http.js";
import { moveStock } from "./stock.js";

export const inventoryRoutes = Router();
inventoryRoutes.use(need("inventory.manage"));

inventoryRoutes.get("/movements", async (req, res) => {
  const productId = req.query.productId ? parse(z.uuid(), req.query.productId) : undefined;
  const list = await prisma.stockMovement.findMany({
    where: { businessId: sessionOf(req).business.id, productId, ...inBranch(req) },
    include: { product: { select: { name: true, variant: true, parent: { select: { name: true } } } } },
    orderBy: { createdAt: "desc" },
    take: 300,
  });
  ok(res, list.map((m) => ({ id: m.id, product: m.product.parent ? `${m.product.parent.name} - ${m.product.variant}` : m.product.name, quantity: num(m.quantity), type: m.type, note: m.note, userName: m.userName, createdAt: m.createdAt })));
});

/** "count" sets the stock to what is on the shelf; "add" brings stock in; the rest take it out. */
inventoryRoutes.post("/adjust", async (req, res) => {
  const input = parse(
    z.object({
      productId: z.uuid(),
      action: z.enum(["count", "add", "remove", "damaged", "expired"]),
      quantity: z.number().min(0).max(1_000_000).refine((q) => Math.abs(q * 1000 - Math.round(q * 1000)) < 1e-6, "A quantity can have at most 3 decimals"),
      note: text(200).default(""),
      batchNo: text(40).default(""),
      expiry: z.iso.date().nullable().default(null),
    }),
    req.body,
  );
  const { business, user, branchId } = sessionOf(req);
  await prisma.$transaction(async (tx) => {
    const where = { id: input.productId, businessId: business.id, deletedAt: null, bundle: false };
    // Locks the row so that a sale can't slip in between reading and writing.
    const { count } = await tx.product.updateMany({ where, data: { trackStock: true } });
    if (!count) throw new HttpError(404, "Product not found");
    const product = await tx.product.findFirstOrThrow({ where });
    const here = branchId ? num((await tx.branchStock.findUnique({ where: { branchId_productId: { branchId, productId: product.id } } }))?.quantity) : num(product.stock);
    const change = input.action === "count" ? Math.round((input.quantity - here) * 1000) / 1000 : input.action === "add" ? input.quantity : -input.quantity;
    const type = input.action === "damaged" || input.action === "expired" ? input.action : "adjustment";
    await moveStock(tx, { businessId: business.id, branchId, productId: product.id, quantity: change, type, note: input.note, userName: user.name }, false, { batchNo: input.batchNo, expiry: input.expiry ? new Date(`${input.expiry}T00:00:00Z`) : null });
    await audit(req, "stock.adjust", `${product.name}: ${change > 0 ? "+" : ""}${change} ${input.note}`, tx);
  });
  ok(res, null);
});

/** Lots in stock, the soonest to expire first. */
inventoryRoutes.get("/batches", async (req, res) => {
  const list = await prisma.batch.findMany({
    where: { businessId: sessionOf(req).business.id, quantity: { gt: 0 }, ...inBranch(req), product: { deletedAt: null } },
    include: { product: { select: { name: true, variant: true, parent: { select: { name: true } } } } },
    orderBy: { expiry: { sort: "asc", nulls: "last" } },
    take: 1000,
  });
  ok(res, list.map((b) => ({ id: b.id, productId: b.productId, product: b.product.parent ? `${b.product.parent.name} - ${b.product.variant}` : b.product.name, batchNo: b.batchNo, expiry: b.expiry?.toISOString().slice(0, 10) ?? null, quantity: num(b.quantity) })));
});

/** Sends stock from the chosen branch to another. */
inventoryRoutes.post("/transfer", async (req, res) => {
  const input = parse(z.object({ productId: z.uuid(), toBranchId: z.uuid("Choose a branch"), quantity: z.number().positive().max(1_000_000) }), req.body);
  const { business, user, branchId } = sessionOf(req);
  const to = await prisma.branch.findFirst({ where: { id: input.toBranchId, businessId: business.id, active: true } });
  if (!branchId || !to || to.id === branchId) throw new HttpError(422, "Choose another branch");
  const from = await prisma.branch.findUniqueOrThrow({ where: { id: branchId } });
  await prisma.$transaction(async (tx) => {
    const product = await tx.product.findFirst({ where: { id: input.productId, businessId: business.id, deletedAt: null, trackStock: true } });
    if (!product) throw new HttpError(422, "This product's stock isn't counted");
    const base = { businessId: business.id, productId: product.id, type: "transfer" as const, userName: user.name };
    // The lots that go out here arrive there.
    const before = product.batchTracked ? await tx.batch.findMany({ where: { productId: product.id, branchId } }) : [];
    await moveStock(tx, { ...base, branchId, quantity: -input.quantity, note: `to ${to.name}` }, true);
    const after = product.batchTracked ? await tx.batch.findMany({ where: { productId: product.id, branchId } }) : [];
    const moved = before
      .map((b) => ({ batchNo: b.batchNo, expiry: b.expiry, quantity: Math.round((num(b.quantity) - num(after.find((a) => a.id === b.id)?.quantity)) * 1000) / 1000 }))
      .filter((b) => b.quantity > 0);
    const rest = Math.round((input.quantity - moved.reduce((s, b) => s + b.quantity, 0)) * 1000) / 1000;
    for (const lot of [...moved, ...(rest > 0 ? [{ batchNo: "", expiry: null, quantity: rest }] : [])]) {
      await moveStock(tx, { ...base, branchId: to.id, quantity: lot.quantity, note: `from ${from.name}` }, false, lot);
    }
    await audit(req, "stock.transfer", `${product.name}: ${input.quantity} ${from.name} -> ${to.name}`, tx);
  });
  ok(res, null);
});
