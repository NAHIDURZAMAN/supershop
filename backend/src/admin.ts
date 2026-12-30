import bcrypt from "bcryptjs";
import { Router } from "express";
import { z } from "zod";
import { adminOnly, userOf } from "./auth.js";
import { prisma } from "./db.js";
import { HttpError, ok, parse } from "./http.js";

const password = z.string().min(8, "The password needs at least 8 characters").max(100);
const role = z.enum(["ADMIN", "CASHIER"]);
const select = { id: true, username: true, name: true, role: true, active: true } as const;

export const userRoutes = Router();
userRoutes.use(adminOnly);
userRoutes.get("/", async (_req, res) => ok(res, await prisma.user.findMany({ select, orderBy: { createdAt: "asc" } })));
userRoutes.post("/", async (req, res) => {
  const input = parse(
    z.object({ username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,30}$/, "Username: 3–30 letters, digits, dot, dash"), name: z.string().trim().min(1, "Enter the name").max(80), password, role }),
    req.body,
  );
  if (await prisma.user.findUnique({ where: { username: input.username } })) throw new HttpError(409, "That username is taken.");
  const { password: plain, ...data } = input;
  ok(res, await prisma.user.create({ data: { ...data, passwordHash: await bcrypt.hash(plain, 12) }, select }), 201);
});
userRoutes.patch("/:id", async (req, res) => {
  const id = parse(z.uuid(), req.params.id);
  const { password: plain, ...input } = parse(z.object({ name: z.string().trim().min(1).max(80), role, active: z.boolean(), password }).partial().strict(), req.body);
  // So that the last admin can't lock everybody out.
  if (id === userOf(req).id && (input.active === false || input.role === "CASHIER")) throw new HttpError(422, "You can't remove your own admin access.");
  ok(res, await prisma.user.update({ where: { id }, data: { ...input, ...(plain && { passwordHash: await bcrypt.hash(plain, 12) }) }, select }));
});

export const shopRoutes = Router();
const shop = () => prisma.shop.upsert({ where: { id: 1 }, create: {}, update: {} });
shopRoutes.get("/", async (_req, res) => ok(res, await shop()));
shopRoutes.put("/", adminOnly, async (req, res) => {
  const text = z.string().trim().max(200);
  const data = parse(z.object({ name: text.min(1, "Enter the shop name"), address: text, phone: text, footer: text }), req.body);
  await shop();
  ok(res, await prisma.shop.update({ where: { id: 1 }, data }));
});
