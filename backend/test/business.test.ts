import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import { after, before, test } from "node:test";
import { app } from "../src/app.js";
import { prisma } from "../src/db.js";

/** Runs after api.test.ts, on the same database: signs in as its owner. */
let server: Server;
let base = "";
let cookie = "";
const call = async (method: string, path: string, body?: unknown) => {
  const res = await fetch(base + path, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), cookie }, body: body ? JSON.stringify(body) : undefined });
  const set = res.headers.get("set-cookie");
  if (set) cookie = set.split(";")[0];
  const json = await res.json().catch(() => null);
  return { status: res.status, data: json?.data, error: json?.error };
};
const done = async (method: string, path: string, body?: unknown) => {
  const r = await call(method, path, body);
  assert.ok(r.status < 300, `${method} ${path}: ${r.status} ${r.error?.message}`);
  return r.data;
};
let cash = "";
let card = "";
let rice = "";
let customer = "";
const stock = async () => (await done("GET", "/products?manage=true")).find((p: { id: string }) => p.id === rice).stock;
const sale = (quantity: number, total: number, payments: unknown[], extra = {}) => ({ clientKey: randomUUID(), items: [{ id: rice, quantity }], total, discount: 0, payments, ...extra });

before(async () => {
  server = app.listen(0);
  base = `http://localhost:${(server.address() as { port: number }).port}/api`;
  await done("POST", "/auth/login", { username: "boss", password: "owner-password" });
  await done("PATCH", "/business", { modules: ["discounts", "customers", "inventory", "purchases", "expenses", "quotes", "shifts"], allowNegativeStock: false });
  [cash, card] = (await done("GET", "/business")).paymentMethods.map((m: { id: string }) => m.id);
});
after(async () => {
  server.close();
  await prisma.$disconnect();
});

test("variants, weighed goods and stock", async () => {
  const parent = await done("POST", "/products", { name: "Rice", unitPrice: 80 });
  const made = await done("POST", "/products", { name: "Rice", parentId: parent.id, variant: "Fine", unitPrice: 100, costPrice: 70, weighed: true, barcode: "8901", openingStock: 10 });
  rice = made.id;
  assert.equal(made.stock, 10);
  assert.equal((await call("POST", "/products", { name: "Other", unitPrice: 1, barcode: "8901" })).status, 409);
  assert.equal((await call("POST", "/sales", sale(50, 5000, [{ methodId: cash, amount: 5000 }]))).status, 409, "can't oversell");
});

test("split payment, due, collection and return", async () => {
  await done("POST", "/shifts/open", { openingCash: 500 });
  customer = (await done("POST", "/customers", { name: "Karim", phone: "01700" })).id;
  const parts = [{ methodId: cash, amount: 50 }, { methodId: card, amount: 40 }];
  assert.equal((await call("POST", "/sales", sale(1.5, 150, parts))).status, 422, "a due needs a customer");
  const made = await done("POST", "/sales", sale(1.5, 150, parts, { customerId: customer }));
  assert.deepEqual([made.paid, made.due, made.method, made.items[0].name], [90, 60, "Cash + Card", "Rice - Fine"]);
  assert.equal(await stock(), 8.5);
  assert.equal((await call("POST", `/sales/${made.id}/pay`, { methodId: cash, amount: 61 })).status, 422);
  await done("POST", `/customers/${customer}/pay`, { methodId: cash, amount: 40 });
  assert.equal((await done("GET", `/sales/${made.id}`)).due, 20);

  const back = await done("POST", `/sales/${made.id}/return`, { items: [{ itemId: made.items[0].id, quantity: 0.5 }], methodId: cash, reason: "damaged bag" });
  assert.deepEqual([back.due, back.returns[0].amount, back.returns[0].refunded], [0, 50, 30]);
  assert.equal(await stock(), 9);
  assert.equal((await call("POST", `/sales/${made.id}/void`, { reason: "x" })).status, 422);
});

test("voiding gives back the money and the stock", async () => {
  const made = await done("POST", "/sales", sale(2, 200, [{ methodId: cash, amount: 500 }]));
  assert.equal(made.change, 300);
  await done("POST", `/sales/${made.id}/void`, { reason: "wrong item" });
  assert.equal(await stock(), 9);
});

test("purchases add stock and track what is owed", async () => {
  const supplier = (await done("POST", "/suppliers", { name: "Mill" })).id;
  const order = await done("POST", "/purchases", { supplierId: supplier, date: "2026-01-01", status: "ordered", items: [{ productId: rice, quantity: 20, unitCost: 75 }] });
  assert.equal(await stock(), 9, "an order is not stock yet");
  await done("POST", `/purchases/${order.id}/receive`);
  assert.equal((await call("POST", `/purchases/${order.id}/receive`)).status, 409);
  assert.equal(await stock(), 29);
  await done("POST", `/purchases/${order.id}/pay`, { amount: 1000, methodId: cash });
  assert.equal((await call("POST", `/purchases/${order.id}/pay`, { amount: 501, methodId: cash })).status, 422);
  await done("POST", `/purchases/${order.id}/return`, { items: [{ itemId: order.items[0].id, quantity: 4 }] });
  assert.equal(await stock(), 25);
  assert.equal((await done("GET", "/suppliers"))[0].due, 200);
  await done("POST", "/inventory/adjust", { productId: rice, action: "count", quantity: 24, note: "shelf count" });
  assert.equal(await stock(), 24);
  const moves = await done("GET", `/inventory/movements?productId=${rice}`);
  assert.equal(Math.round(moves.reduce((s: number, m: { quantity: number }) => s + m.quantity, 0) * 1000) / 1000, 24, "movements add up to the stock");
});

test("expenses, the cash drawer, quotations and reports", async () => {
  await done("POST", "/expenses", { category: "Tea", amount: 25, methodId: cash });
  const shift = (await done("GET", "/shifts")).current;
  // 500 float + 50 + 40 collected - 30 refund + 200 - 200 voided - 1000 to the supplier - 25 expense
  assert.equal(shift.expectedCash, -465);
  await done("POST", "/shifts/close", { countedCash: 100 });
  const held = await done("POST", "/held", { kind: "quote", total: 100, cart: { items: [{ id: rice, name: "Rice - Fine", unitPrice: 100, quantity: 1 }] } });
  await done("POST", "/sales", sale(1, 100, [{ methodId: cash, amount: 100 }], { heldId: held.id }));
  assert.deepEqual(await done("GET", "/held"), []);
  const report = await done("GET", "/reports");
  assert.equal(report.summary.returns, 50);
  assert.equal(report.summary.expenses, 25);
  assert.equal((await done("GET", "/reports/dashboard")).products > 0, true);
});

test("importing a spreadsheet is all or nothing", async () => {
  const bad = await done("POST", "/products/import", { rows: [{ name: "Salt", price: "20" }, { name: "Oil", price: "abc" }] });
  assert.equal(bad.errors.length, 1);
  assert.equal(bad.created, 0);
  const good = await done("POST", "/products/import", { rows: [{ name: "Salt", price: "20", category: "Spice", stock: "5" }, { name: "Tea", price: "12" }] });
  assert.deepEqual([good.created, good.updated], [1, 1]);
});
