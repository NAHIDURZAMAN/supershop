import bcrypt from "bcryptjs";
import { Router, type Request, type RequestHandler, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { prisma } from "./db.js";
import type { Business, Role, User } from "./generated/prisma/client.js";
import { HttpError, ok, parse } from "./http.js";
import { PERMISSIONS, type Permission } from "./presets.js";

const secret = process.env.JWT_SECRET ?? "";
if (secret.length < 32) throw new Error("JWT_SECRET must be at least 32 characters (see .env.example)");

const COOKIE = "supershop";
const HOURS = 14; // one long shift

/** Who is asking, and for which business. Every query is limited to `business.id`. */
export interface Session {
  user: User & { role: Role };
  business: Business;
  permissions: Permission[];
  /** With branches on: where this request records things. */
  branchId: string | null;
  /** With branches on: which branch lists and reports show; null for all. */
  viewBranch: string | null;
}
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      session?: Session;
    }
  }
}

export const password = z.string().min(8, "The password needs at least 8 characters").max(100);
export const username = z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,30}$/, "Username: 3–30 letters, digits, dot, dash");

export const permissionsOf = (role: Role): Permission[] => (role.isOwner ? [...PERMISSIONS] : (role.permissions as Permission[]));

export const presentUser = (user: User & { role: Role }) => ({
  id: user.id,
  username: user.username,
  name: user.name,
  roleId: user.roleId,
  role: user.role.name,
  isOwner: user.role.isOwner,
  permissions: permissionsOf(user.role),
  active: user.active,
  branchId: user.branchId,
});

export function startSession(res: Response, user: User) {
  res.cookie(COOKIE, jwt.sign({ sub: user.id, v: user.tokenVersion }, secret, { expiresIn: `${HOURS}h` }), {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.COOKIE_SECURE === "true",
    maxAge: HOURS * 3_600_000,
  });
}

/** Read on every request, so disabling a user or changing a password or role takes effect at once. */
export const signedIn: RequestHandler = async (req, _res, next) => {
  let claims: { sub: string; v: number };
  try {
    claims = jwt.verify(req.cookies?.[COOKIE] ?? "", secret) as { sub: string; v: number };
  } catch {
    return next(new HttpError(401, "Please sign in"));
  }
  const found = await prisma.user.findUnique({ where: { id: claims.sub }, include: { role: true, business: true } });
  if (!found?.active || found.tokenVersion !== claims.v) return next(new HttpError(401, "Please sign in"));
  const { business, ...user } = found;
  let branchId: string | null = null;
  let viewBranch: string | null = null;
  if (business.modules.includes("branches")) {
    const branches = await prisma.branch.findMany({ where: { businessId: business.id, active: true }, orderBy: { createdAt: "asc" }, select: { id: true } });
    const asked = String(req.headers["x-branch"] ?? "");
    // Someone tied to a branch sees and records only there.
    const chosen = user.branchId ?? branches.find((b) => b.id === asked)?.id;
    branchId = chosen ?? branches[0]?.id ?? null;
    viewBranch = user.branchId ?? (asked === "all" ? null : branchId);
  }
  req.session = { user, business, permissions: permissionsOf(user.role), branchId, viewBranch };
  next();
};

export const sessionOf = (req: Request) => req.session!;
export const can = (req: Request, permission: Permission) => sessionOf(req).permissions.includes(permission);
export const need =
  (permission: Permission): RequestHandler =>
  (req, _res, next) =>
    next(can(req, permission) ? undefined : new HttpError(403, "You don't have permission to do this"));

export const authRoutes = Router();

const limit = rateLimit({
  windowMs: 15 * 60_000,
  limit: 20,
  skipSuccessfulRequests: true,
  message: { status: "error", error: { name: "TooMany", message: "Too many attempts. Try again later." } },
});

authRoutes.post("/login", limit, async (req, res) => {
  const input = parse(z.object({ username: z.string().trim().toLowerCase(), password: z.string().max(100) }), req.body);
  const user = await prisma.user.findUnique({ where: { username: input.username }, include: { role: true } });
  if (!user?.active || !(await bcrypt.compare(input.password, user.passwordHash))) throw new HttpError(401, "Wrong username or password");
  startSession(res, user);
  ok(res, presentUser(user));
});
authRoutes.post("/logout", (_req, res) => {
  res.clearCookie(COOKIE);
  ok(res, null);
});
authRoutes.get("/me", signedIn, (req, res) => ok(res, presentUser(sessionOf(req).user)));
/** Anyone changes their own password; their other sessions end. */
authRoutes.post("/password", limit, signedIn, async (req, res) => {
  const input = parse(z.object({ current: z.string().max(100), next: password }), req.body);
  const { user } = sessionOf(req);
  if (!(await bcrypt.compare(input.current, user.passwordHash))) throw new HttpError(422, "The current password is wrong");
  const updated = await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(input.next, 12), tokenVersion: { increment: 1 } } });
  startSession(res, updated);
  ok(res, null);
});
