import bcrypt from "bcryptjs";
import { Router, type Request, type RequestHandler } from "express";
import rateLimit from "express-rate-limit";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { prisma } from "./db.js";
import { HttpError, ok, parse } from "./http.js";

const secret = process.env.JWT_SECRET ?? "";
if (secret.length < 32) throw new Error("JWT_SECRET must be at least 32 characters (see .env.example)");

const COOKIE = "supershop";
const HOURS = 14; // one long shift

export interface SessionUser {
  id: string;
  username: string;
  name: string;
  role: "ADMIN" | "CASHIER";
}
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: SessionUser;
    }
  }
}

const present = (u: { id: string; username: string; name: string; role: string }): SessionUser => ({ id: u.id, username: u.username, name: u.name, role: u.role as SessionUser["role"] });

/** The user is read on every request, so deactivating someone takes effect at once. */
export const signedIn: RequestHandler = async (req, _res, next) => {
  try {
    const { sub } = jwt.verify(req.cookies?.[COOKIE] ?? "", secret) as { sub: string };
    const user = await prisma.user.findUnique({ where: { id: sub } });
    if (!user?.active) return next(new HttpError(401, "Please sign in"));
    req.user = present(user);
    next();
  } catch {
    next(new HttpError(401, "Please sign in"));
  }
};

export const adminOnly: RequestHandler = (req, _res, next) => next(req.user?.role === "ADMIN" ? undefined : new HttpError(403, "Only an admin can do this"));

export const userOf = (req: Request) => req.user!;

export const authRoutes = Router();
authRoutes.post("/login", rateLimit({ windowMs: 15 * 60_000, limit: 20, skipSuccessfulRequests: true, message: { status: "error", error: { name: "TooMany", message: "Too many attempts. Try again later." } } }), async (req, res) => {
  const { username, password } = parse(z.object({ username: z.string().trim().toLowerCase(), password: z.string().max(100) }), req.body);
  const user = await prisma.user.findUnique({ where: { username } });
  if (!user?.active || !(await bcrypt.compare(password, user.passwordHash))) throw new HttpError(401, "Wrong username or password");
  res.cookie(COOKIE, jwt.sign({ sub: user.id }, secret, { expiresIn: `${HOURS}h` }), {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.COOKIE_SECURE === "true",
    maxAge: HOURS * 3_600_000,
  });
  ok(res, present(user));
});
authRoutes.post("/logout", (_req, res) => {
  res.clearCookie(COOKIE);
  ok(res, null);
});
authRoutes.get("/me", signedIn, (req, res) => ok(res, userOf(req)));
