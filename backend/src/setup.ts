import bcrypt from "bcryptjs";
import { Router } from "express";
import { z } from "zod";
import { password, presentUser, startSession, username } from "./auth.js";
import { profileFields } from "./business.js";
import { prisma } from "./db.js";
import { HttpError, ok, parse } from "./http.js";
import { DEFAULT_ROLES, TEMPLATES } from "./presets.js";

const setupSchema = z
  .object({
    business: z.object(profileFields).partial().required({ name: true }).strict(),
    categories: z.array(z.string().trim().min(1).max(40)).max(100),
    fields: z.array(z.object({ label: z.string().trim().min(1).max(40), type: z.enum(["text", "number", "date", "choice"]), options: z.array(z.string().max(40)).default([]) })).max(30),
    paymentMethods: z.array(z.object({ name: z.string().trim().min(1).max(30), isCash: z.boolean() })).min(1, "Choose at least one payment method").max(30),
    owner: z.object({ name: z.string().trim().min(1, "Enter your name").max(80), username, password }),
  })
  .strict();

export const setupRoutes = Router();

/** Public: whether the wizard is needed, and how the sign-in screen should look. */
setupRoutes.get("/", async (_req, res) => {
  // With several businesses on one server there is no single brand to show.
  const [first, second] = await prisma.business.findMany({ take: 2, select: { name: true, language: true, logoUrl: true, brandColor: true } });
  ok(res, { needed: !first, templates: first ? [] : TEMPLATES, brand: first && !second ? first : null });
});

/** First run only: creates the business, its roles and the owner, and signs the owner in. */
setupRoutes.post("/", async (req, res) => {
  const input = parse(setupSchema, req.body);
  const passwordHash = await bcrypt.hash(input.owner.password, 12);
  const unique = <T>(list: T[], key: (item: T) => string) => [...new Map(list.map((i) => [key(i).toLowerCase(), i])).values()];

  const owner = await prisma.$transaction(async (tx) => {
    // Two people finishing the wizard together must not create two businesses.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(7301)`;
    if (await tx.business.count()) throw new HttpError(409, "This installation is already set up. Sign in instead.");
    const business = await tx.business.create({
      data: {
        ...input.business,
        categories: { create: unique(input.categories, (c) => c).map((name, i) => ({ name, position: i + 1 })) },
        attributes: { create: unique(input.fields, (f) => f.label).map((f, i) => ({ ...f, position: i + 1 })) },
        paymentMethods: { create: unique(input.paymentMethods, (m) => m.name).map((m, i) => ({ ...m, position: i + 1 })) },
        roles: { create: DEFAULT_ROLES },
      },
      include: { roles: true },
    });
    const role = business.roles.find((r) => r.isOwner)!;
    return tx.user.create({ data: { businessId: business.id, roleId: role.id, name: input.owner.name, username: input.owner.username, passwordHash }, include: { role: true } });
  });
  startSession(res, owner);
  ok(res, presentUser(owner), 201);
});
