/** Orders sent from the counter to the kitchen. */
import { Router } from "express";
import { z } from "zod";
import { need, sessionOf } from "./auth.js";
import { idOf, inBranch, quantity, text } from "./common.js";
import { prisma } from "./db.js";
import { HttpError, ok, parse } from "./http.js";

export const kitchenRoutes = Router();
kitchenRoutes.use(need("sales.create"));

kitchenRoutes.get("/", async (req, res) => {
  const list = await prisma.kitchenTicket.findMany({ where: { businessId: sessionOf(req).business.id, ...inBranch(req), status: { not: "served" } }, orderBy: { createdAt: "asc" }, take: 200 });
  ok(res, list.map(({ businessId: _b, ...t }) => t));
});
kitchenRoutes.post("/", async (req, res) => {
  const input = parse(z.object({ tableName: text(20).default(""), items: z.array(z.object({ name: text(200).min(1), quantity })).min(1).max(100) }), req.body);
  const { business, user, branchId } = sessionOf(req);
  const made = await prisma.kitchenTicket.create({ data: { ...input, businessId: business.id, branchId, userName: user.name } });
  ok(res, { id: made.id }, 201);
});
kitchenRoutes.post("/:id/status", async (req, res) => {
  const { status } = parse(z.object({ status: z.enum(["new", "ready", "served"]) }), req.body);
  const { count } = await prisma.kitchenTicket.updateMany({ where: { id: idOf(req.params.id), businessId: sessionOf(req).business.id }, data: { status } });
  if (!count) throw new HttpError(404, "Not found");
  ok(res, null);
});
