import bcrypt from "bcryptjs";
import { Router, type Request } from "express";
import { z } from "zod";
import { need, password, permissionsOf, presentUser, sessionOf, username } from "./auth.js";
import { prisma } from "./db.js";
import type { Role } from "./generated/prisma/client.js";
import { HttpError, ok, parse, unique } from "./http.js";
import { PERMISSIONS } from "./presets.js";

/** Nobody can hand out, or take over, more than they have themselves. */
function assertWithinReach(req: Request, role: Pick<Role, "isOwner" | "permissions">) {
  const { user, permissions } = sessionOf(req);
  if (user.role.isOwner) return;
  if (role.isOwner || role.permissions.some((p) => !(permissions as string[]).includes(p))) {
    throw new HttpError(403, "That role has more access than yours");
  }
}

async function roleFor(req: Request, id: string) {
  const role = await prisma.role.findFirst({ where: { id, businessId: sessionOf(req).business.id } });
  if (!role) throw new HttpError(422, "Choose a role");
  assertWithinReach(req, role);
  return role;
}

const idOf = (value: unknown) => parse(z.uuid("Not found"), value);
const name = z.string().trim().min(1, "Enter the name").max(80);

async function checkBranch(req: Request, id: string | null | undefined) {
  if (id && !(await prisma.branch.count({ where: { id, businessId: sessionOf(req).business.id } }))) throw new HttpError(422, "Choose a branch");
}

export const userRoutes = Router();
userRoutes.use(need("users.manage"));

userRoutes.get("/", async (req, res) => {
  const users = await prisma.user.findMany({ where: { businessId: sessionOf(req).business.id }, include: { role: true }, orderBy: { createdAt: "asc" } });
  ok(res, users.map(presentUser));
});
userRoutes.post("/", async (req, res) => {
  const input = parse(z.object({ username, name, password, roleId: z.uuid("Choose a role"), branchId: z.uuid().nullable().default(null) }), req.body);
  await roleFor(req, input.roleId);
  await checkBranch(req, input.branchId);
  const { password: plain, ...data } = input;
  const passwordHash = await bcrypt.hash(plain, 12);
  const user = await unique("That username is taken.", () =>
    prisma.user.create({ data: { ...data, passwordHash, businessId: sessionOf(req).business.id }, include: { role: true } }),
  );
  ok(res, presentUser(user), 201);
});
userRoutes.patch("/:id", async (req, res) => {
  const id = idOf(req.params.id);
  const input = parse(z.object({ name, roleId: z.uuid(), active: z.boolean(), password, branchId: z.uuid().nullable() }).partial().strict(), req.body);
  const { business, user: me } = sessionOf(req);
  const target = await prisma.user.findFirst({ where: { id, businessId: business.id }, include: { role: true } });
  if (!target) throw new HttpError(404, "User not found");
  assertWithinReach(req, target.role);
  // Also keeps an owner in place: only an owner can change owners, and never themselves.
  if (id === me.id && (input.active === false || (input.roleId && input.roleId !== me.roleId))) throw new HttpError(422, "You can't remove your own access.");
  if (id === me.id && input.password) throw new HttpError(422, "Change your own password from your account.");
  if (input.roleId) await roleFor(req, input.roleId);
  await checkBranch(req, input.branchId);
  const { password: plain, ...data } = input;
  const updated = await prisma.user.update({
    where: { id },
    data: { ...data, ...(plain && { passwordHash: await bcrypt.hash(plain, 12), tokenVersion: { increment: 1 } }) },
    include: { role: true },
  });
  ok(res, presentUser(updated));
});

const roleSchema = z
  .object({ name: z.string().trim().min(1, "Enter the role name").max(40), permissions: z.array(z.enum(PERMISSIONS)).transform((list) => [...new Set(list)]) })
  .strict();

export const roleRoutes = Router();
roleRoutes.use(need("users.manage"));

roleRoutes.get("/", async (req, res) => {
  const roles = await prisma.role.findMany({ where: { businessId: sessionOf(req).business.id }, orderBy: [{ isOwner: "desc" }, { name: "asc" }], include: { _count: { select: { users: true } } } });
  ok(res, roles.map((r) => ({ id: r.id, name: r.name, isOwner: r.isOwner, permissions: permissionsOf(r), users: r._count.users })));
});

async function editableRole(req: Request) {
  const role = await prisma.role.findFirst({ where: { id: idOf(req.params.id), businessId: sessionOf(req).business.id } });
  if (!role) throw new HttpError(404, "Role not found");
  if (role.isOwner) throw new HttpError(422, "The owner role can't be changed.");
  if (role.id === sessionOf(req).user.roleId) throw new HttpError(422, "You can't change your own role.");
  assertWithinReach(req, role);
  return role;
}
const TAKEN = "A role with that name exists already.";

roleRoutes.post("/", async (req, res) => {
  const input = parse(roleSchema, req.body);
  assertWithinReach(req, { ...input, isOwner: false });
  ok(res, await unique(TAKEN, () => prisma.role.create({ data: { ...input, businessId: sessionOf(req).business.id } })), 201);
});
roleRoutes.patch("/:id", async (req, res) => {
  const input = parse(roleSchema.partial(), req.body);
  const { id } = await editableRole(req);
  if (input.permissions) assertWithinReach(req, { permissions: input.permissions, isOwner: false });
  ok(res, await unique(TAKEN, () => prisma.role.update({ where: { id }, data: input })));
});
roleRoutes.delete("/:id", async (req, res) => {
  const { id } = await editableRole(req);
  if (await prisma.user.count({ where: { roleId: id } })) throw new HttpError(422, "Users still have this role.");
  await prisma.role.delete({ where: { id } });
  ok(res, null);
});
