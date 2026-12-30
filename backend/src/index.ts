import "dotenv/config";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cookieParser from "cookie-parser";
import express from "express";
import helmet from "helmet";
import { shopRoutes, userRoutes } from "./admin.js";
import { authRoutes, signedIn } from "./auth.js";
import { errorHandler, HttpError } from "./http.js";
import { menuRoutes, uploadsDir } from "./menu.js";
import { salesRoutes } from "./sales.js";

const app = express();
// The shop's LAN usually has no HTTPS, so browsers must not be told to upgrade requests.
app.use(helmet({ contentSecurityPolicy: { directives: { upgradeInsecureRequests: null, imgSrc: ["'self'", "data:", "blob:"], scriptSrc: ["'self'"] } }, hsts: false }));
app.use(cookieParser());
app.use(express.json({ limit: "100kb" }));
app.use("/uploads", express.static(uploadsDir, { index: false }));

app.use("/api/auth", authRoutes);
app.use("/api/menu", signedIn, menuRoutes);
app.use("/api/sales", signedIn, salesRoutes);
app.use("/api/users", signedIn, userRoutes);
app.use("/api/shop", signedIn, shopRoutes);
app.use("/api", (_req, _res, next) => next(new HttpError(404, "Not found")));

// The built app, when there is one.
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../app/dist");
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.get("/{*path}", (_req, res) => res.sendFile(path.join(dist, "index.html")));
}
app.use(errorHandler);

const port = Number(process.env.PORT ?? 3060);
app.listen(port, () => console.log(`Supershop on http://localhost:${port}`));
