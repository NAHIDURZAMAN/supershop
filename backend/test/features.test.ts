import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import { after, before, test } from "node:test";
import { app } from "../src/app.js";
import { prisma } from "../src/db.js";

/** Runs after the other API tests, on the same database. */
let server: Server;
let base = "";
let cookie = "";
let branch = "";
const call = async (method: string, path: string, body?: unknown) => {
  const res = await fetch(base + path, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(branch && { "x-branch": branch }), cookie }, body: body ? JSON.stringify(body) : undefined });
  const set = res.headers.get("set-cookie");
  if (set) cookie = set.split(";")[0];
  const json = await res.json().catch(() => null);
  return { status: res.status, data: json?.data, error: json?.error?.message as string | undefined };
};
const done = async (method: string, path: string, body?: unknown) => {
  const r = await call(method, path, body);
  assert.ok(r.status < 300, `${method} ${path}: ${r.status} ${r.error}`);
  return r.data;
};
let cash = "";
const product = async (id: string) => (await done("GET", "/products?manage=true")).find((p: { id: string }) => p.id === id);
const sale = (items: unknown[], total: number, extra = {}) => ({ clientKey: randomUUID(), items, total, discount: 0, payments: [{ methodId: cash, amount: total }], ...extra });
const make = (name: string, extra = {}) => done("POST", "/products", { name, unitPrice: 100, ...extra });

before(async () => {
  server = app.listen(0);
  base = `http://localhost:${(server.address() as { port: number }).port}/api`;
  await done("POST", "/auth/login", { username: "boss", password: "owner-password" });
  await done("PATCH", "/business", { modules: ["discounts", "customers", "inventory", "purchases", "loyalty", "batches", "serials", "prescriptions", "restaurant"], allowNegativeStock: false, loyaltyEarn: 5, loyaltyValue: 1 });
  cash = (await done("GET", "/business")).paymentMethods[0].id;
});
after(async () => {
  server.close();
  await prisma.$disconnect();
});

test("payment numbers are saved with the method", async () => {
  await done("POST", "/business/payment-methods", { name: "My wallet", accountNo: "01700-000000", showOnReceipt: true });
  const made = (await done("GET", "/business")).paymentMethods.find((m: { name: string }) => m.name === "My wallet");
  assert.deepEqual([made.accountNo, made.showOnReceipt], ["01700-000000", true]);
});

test("wholesale price, standing discount and points", async () => {
  const p = await make("Soap", { wholesalePrice: 80 });
  const c = await done("POST", "/customers", { name: "Depot", wholesale: true, discountPercent: 10 });
  const first = await done("POST", "/sales", sale([{ id: p.id, quantity: 5 }], 360, { customerId: c.id }));
  assert.deepEqual([first.discount, first.pointsEarned], [40, 18]);
  const second = await done("POST", "/sales", sale([{ id: p.id, quantity: 1 }], 62, { customerId: c.id, usePoints: 10 }));
  assert.equal(second.total, 62);
  const points = async () => (await done("GET", "/customers")).find((x: { id: string }) => x.id === c.id).points;
  assert.equal(await points(), 11);
  await done("POST", `/sales/${second.id}/void`, { reason: "x" });
  assert.equal(await points(), 18);
});

test("bundles move what is inside them, and voiding puts it back", async () => {
  const a = await make("Cup", { openingStock: 10, costPrice: 20 });
  const b = await make("Saucer", { openingStock: 10, costPrice: 10 });
  const set = await make("Tea set", { parts: [{ productId: a.id, quantity: 2 }, { productId: b.id, quantity: 1 }] });
  const made = await done("POST", "/sales", sale([{ id: set.id, quantity: 3 }], 300));
  assert.deepEqual([(await product(a.id)).stock, (await product(b.id)).stock], [4, 7]);
  await done("POST", `/sales/${made.id}/void`, { reason: "x" });
  assert.deepEqual([(await product(a.id)).stock, (await product(b.id)).stock], [10, 10]);
  assert.equal((await call("DELETE", `/products/${a.id}`)).status, 422);
});

test("lots go out oldest first, and expired ones are not sold", async () => {
  const p = await make("Syrup", { batchTracked: true, needsPrescription: true, openingStock: 2, batchNo: "OLD", expiry: "2020-01-01" });
  const line = [{ id: p.id, quantity: 1 }];
  assert.match((await call("POST", "/sales", sale(line, 100, { prescription: "Dr A" }))).error!, /expired/);
  await done("POST", "/inventory/adjust", { productId: p.id, action: "add", quantity: 5, batchNo: "B2", expiry: "2040-01-01" });
  await done("POST", "/inventory/adjust", { productId: p.id, action: "add", quantity: 5, batchNo: "B1", expiry: "2035-01-01" });
  assert.equal((await call("POST", "/sales", sale(line, 100))).status, 422, "needs a prescription");
  await done("POST", "/sales", sale([{ id: p.id, quantity: 7 }], 700, { prescription: "Dr A" }));
  const lots = Object.fromEntries((await done("GET", "/inventory/batches")).map((x: { batchNo: string; quantity: number }) => [x.batchNo, x.quantity]));
  assert.deepEqual(lots, { OLD: 2, B2: 3 });
});

test("serial numbers are asked for and can't be sold twice", async () => {
  const p = await make("Phone", { serialTracked: true, warrantyMonths: 12 });
  assert.equal((await call("POST", "/sales", sale([{ id: p.id, quantity: 1 }], 100))).status, 422);
  const made = await done("POST", "/sales", sale([{ id: p.id, quantity: 1, serials: ["SN1"] }], 100));
  assert.ok(made.items[0].warrantyUntil);
  assert.match((await call("POST", "/sales", sale([{ id: p.id, quantity: 1, serials: ["SN1"] }], 100))).error!, /already sold/);
  assert.equal((await done("GET", "/sales?q=SN1")).sales.length, 1);
});

test("kitchen tickets and a sale made earlier", async () => {
  const t = await done("POST", "/kitchen", { tableName: "T1", items: [{ name: "Soup", quantity: 2 }] });
  await done("POST", `/kitchen/${t.id}/status`, { status: "served" });
  assert.deepEqual(await done("GET", "/kitchen"), []);
  const p = await make("Water");
  const soldAt = new Date(Date.now() - 2 * 86_400_000).toISOString();
  const made = await done("POST", "/sales", sale([{ id: p.id, quantity: 1 }], 100, { soldAt }));
  assert.equal(made.createdAt, soldAt);
  assert.equal((await call("POST", "/sales", sale([{ id: p.id, quantity: 1 }], 100, { soldAt: "2020-01-01T00:00:00.000Z" }))).status, 422);
});

test("branches keep their own stock, and stock moves between them", async () => {
  const p = await make("Flour", { openingStock: 10 });
  await done("PATCH", "/business", { modules: ["inventory", "discounts", "branches"] });
  const main = (await done("GET", "/business")).branches[0].id;
  const second = (await done("POST", "/business/branches", { name: "Station road" })).id;
  branch = second;
  assert.equal((await product(p.id)).stock, 0);
  assert.equal((await call("POST", "/sales", sale([{ id: p.id, quantity: 1 }], 100))).status, 409, "nothing here yet");
  branch = main;
  await done("POST", "/inventory/transfer", { productId: p.id, toBranchId: second, quantity: 4 });
  assert.equal((await product(p.id)).stock, 6);
  branch = second;
  await done("POST", "/sales", sale([{ id: p.id, quantity: 1 }], 100));
  assert.equal((await product(p.id)).stock, 3);
  assert.equal((await done("GET", "/sales")).sales.length, 1);
  branch = "all";
  assert.equal((await product(p.id)).stock, 9);
  assert.ok((await done("GET", "/sales")).sales.length > 1);
  branch = "";
});
