/** The owner's copy of everything, and the log of sensitive actions. */
import { Router } from "express";
import { need, sessionOf } from "./auth.js";
import { audit } from "./common.js";
import { prisma } from "./db.js";
import { ok } from "./http.js";

export const dataRoutes = Router();
dataRoutes.use(need("settings.manage"));

dataRoutes.get("/audit", async (req, res) => {
  ok(res, await prisma.auditLog.findMany({ where: { businessId: sessionOf(req).business.id }, orderBy: { createdAt: "desc" }, take: 300 }));
});

/** Every record of this business as one JSON file. Passwords are left out. */
dataRoutes.get("/export", async (req, res) => {
  const where = { businessId: sessionOf(req).business.id };
  const data = {
    exportedAt: new Date().toISOString(),
    business: sessionOf(req).business,
    users: await prisma.user.findMany({ where, select: { id: true, username: true, name: true, active: true, roleId: true } }),
    roles: await prisma.role.findMany({ where }),
    categories: await prisma.category.findMany({ where }),
    attributes: await prisma.attribute.findMany({ where }),
    paymentMethods: await prisma.paymentMethod.findMany({ where }),
    products: await prisma.product.findMany({ where }),
    customers: await prisma.customer.findMany({ where }),
    suppliers: await prisma.supplier.findMany({ where }),
    sales: await prisma.sale.findMany({ where, include: { items: true } }),
    returns: await prisma.saleReturn.findMany({ where }),
    payments: await prisma.payment.findMany({ where }),
    purchases: await prisma.purchase.findMany({ where, include: { items: true } }),
    stockMovements: await prisma.stockMovement.findMany({ where }),
    expenses: await prisma.expense.findMany({ where }),
    shifts: await prisma.shift.findMany({ where }),
    branches: await prisma.branch.findMany({ where, include: { stock: true } }),
    batches: await prisma.batch.findMany({ where }),
    bundles: await prisma.bundleItem.findMany({ where: { bundle: where } }),
  };
  await audit(req, "data.export", "");
  ok(res, data);
});
