import { Router } from "express";
import { z } from "zod";
import { need, sessionOf } from "./auth.js";
import { audit, num, text } from "./common.js";
import { prisma } from "./db.js";
import { HttpError, ok, parse } from "./http.js";
import { moveStock } from "./stock.js";

export const inventoryRoutes = Router();
inventoryRoutes.use(need("inventory.manage"));

inventoryRoutes.get("/movements", async (req, res) => {
  const productId = req.query.productId ? parse(z.uuid(), req.query.productId) : undefined;
  const list = await prisma.stockMovement.findMany({
    where: { businessId: sessionOf(req).business.id, productId },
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
    }),
    req.body,
  );
  const { business, user } = sessionOf(req);
  await prisma.$transaction(async (tx) => {
    const where = { id: input.productId, businessId: business.id, deletedAt: null };
    // Locks the row so that a sale can't slip in between reading and writing.
    const { count } = await tx.product.updateMany({ where, data: { trackStock: true } });
    if (!count) throw new HttpError(404, "Product not found");
    const product = await tx.product.findFirstOrThrow({ where });
    const change = input.action === "count" ? Math.round((input.quantity - num(product.stock)) * 1000) / 1000 : input.action === "add" ? input.quantity : -input.quantity;
    const type = input.action === "damaged" || input.action === "expired" ? input.action : "adjustment";
    await moveStock(tx, { businessId: business.id, productId: product.id, quantity: change, type, note: input.note, userName: user.name });
    await audit(req, "stock.adjust", `${product.name}: ${change > 0 ? "+" : ""}${change} ${input.note}`, tx);
  });
  ok(res, null);
});
