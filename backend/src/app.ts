import "dotenv/config";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cookieParser from "cookie-parser";
import express from "express";
import helmet from "helmet";
import { authRoutes, signedIn } from "./auth.js";
import { businessRoutes } from "./business.js";
import { expenseRoutes, shiftRoutes } from "./cash.js";
import { dataRoutes } from "./data.js";
import { inventoryRoutes } from "./inventory.js";
import { kitchenRoutes } from "./kitchen.js";
import { customerRoutes, supplierRoutes } from "./parties.js";
import { purchaseRoutes } from "./purchases.js";
import { reportRoutes } from "./reports.js";
import { errorHandler, HttpError } from "./http.js";
import { productRoutes } from "./products.js";
import { heldRoutes, salesRoutes } from "./sales.js";
import { setupRoutes } from "./setup.js";
import { uploadsDir } from "./uploads.js";
import { roleRoutes, userRoutes } from "./users.js";

export const app = express();
// The shop's LAN usually has no HTTPS, so browsers must not be told to upgrade requests.
app.use(helmet({ contentSecurityPolicy: { directives: { upgradeInsecureRequests: null, imgSrc: ["'self'", "data:", "blob:"], scriptSrc: ["'self'"] } }, hsts: false }));
app.use(cookieParser());
app.use(express.json({ limit: "2mb" }));
app.use("/uploads", express.static(uploadsDir, { index: false }));

app.use("/api/setup", setupRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/business", signedIn, businessRoutes);
app.use("/api/products", signedIn, productRoutes);
app.use("/api/sales", signedIn, salesRoutes);
app.use("/api/users", signedIn, userRoutes);
app.use("/api/roles", signedIn, roleRoutes);
for (const [path, router] of Object.entries({ held: heldRoutes, customers: customerRoutes, suppliers: supplierRoutes, purchases: purchaseRoutes, inventory: inventoryRoutes, expenses: expenseRoutes, shifts: shiftRoutes, reports: reportRoutes, data: dataRoutes, kitchen: kitchenRoutes })) {
  app.use(`/api/${path}`, signedIn, router);
}
app.use("/api", (_req, _res, next) => next(new HttpError(404, "Not found")));

// The built app, when there is one.
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../app/dist");
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.get("/{*path}", (_req, res) => res.sendFile(path.join(dist, "index.html")));
}
app.use(errorHandler);
