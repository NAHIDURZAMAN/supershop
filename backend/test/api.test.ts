import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import { after, before, test } from "node:test";
import bcrypt from "bcryptjs";
import { app } from "../src/app.js";
import { prisma } from "../src/db.js";
import { dateIn } from "../src/money.js";

let server: Server;
let base = "";

/** A browser: keeps its session cookie. */
function client() {
  let cookie = "";
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(base + path, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), cookie }, body: body ? JSON.stringify(body) : undefined });
    const set = res.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    const json = await res.json().catch(() => null);
    return { status: res.status, data: json?.data, error: json?.error };
  };
  return call;
}
const owner = client();
const cashier = client();
let cash = "";
let card = "";
let tea = "";

const setup = {
  business: { name: "Test Shop", type: "grocery", modules: ["discounts", "tax", "customers"], taxRate: 10, taxInclusive: false },
  categories: ["Drinks"],
  fields: [{ label: "Size", type: "choice", options: ["S", "L"] }],
  paymentMethods: [{ name: "Cash", isCash: true }, { name: "Card", isCash: false }],
  owner: { name: "Owner", username: "boss", password: "owner-password" },
};
const sale = ({ methodId, received, ...extra }: Record<string, unknown> = {}) => ({
  clientKey: randomUUID(),
  items: [{ id: tea, quantity: 2 }],
  total: 22,
  discount: 0,
  payments: [{ methodId: methodId ?? cash, amount: received ?? 50 }],
  ...extra,
});

before(async () => {
  server = app.listen(0);
  base = `http://localhost:${(server.address() as { port: number }).port}/api`;
});
after(async () => {
  server.close();
  await prisma.$disconnect();
});

test("the wizard runs once and signs the owner in", async () => {
  assert.equal((await owner("GET", "/setup")).data.needed, true);
  assert.equal((await owner("POST", "/setup", setup)).status, 201);
  assert.equal((await client()("POST", "/setup", setup)).status, 409);
  const { data } = await owner("GET", "/business");
  assert.equal(data.name, "Test Shop");
  [cash, card] = data.paymentMethods.map((m: { id: string }) => m.id);
  const size = data.attributes[0].id;
  const product = { name: "Tea", unitPrice: 10, categoryId: data.categories[0].id };
  assert.equal((await owner("POST", "/products", { ...product, attributes: { [size]: "XXL" } })).status, 422);
  const made = await owner("POST", "/products", { ...product, attributes: { [size]: "L" } });
  assert.equal(made.status, 201);
  tea = made.data.id;
});

test("a sale: tax, change, memo numbers, and no double charge", async () => {
  const request = sale();
  const first = await owner("POST", "/sales", request);
  assert.deepEqual([first.status, first.data.memoNo, first.data.tax, first.data.total, first.data.change], [201, 1, 2, 22, 28]);
  assert.equal((await owner("POST", "/sales", request)).data.id, first.data.id);
  const changed = await owner("POST", "/sales", { ...request, items: [{ id: tea, quantity: 3 }], total: 33 });
  assert.deepEqual([changed.status, changed.error.code], [409, "ALREADY_SAVED"]);

  const twice = sale();
  const both = await Promise.all([owner("POST", "/sales", twice), owner("POST", "/sales", twice)]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 201]);
  assert.equal(both[0].data.id, both[1].data.id);
  assert.equal((await owner("POST", "/sales", sale({ methodId: card, received: 22 }))).data.memoNo, 3);

  assert.equal((await owner("POST", "/sales", sale({ total: 20 }))).status, 409, "a total without tax is refused");
  assert.equal((await owner("POST", "/sales", sale({ received: 5 }))).status, 422);
});

test("dates: a lone 'to' shows that day", async () => {
  const today = dateIn("Asia/Dhaka");
  await prisma.sale.updateMany({ where: { memoNo: 1 }, data: { date: new Date("2020-01-05T00:00:00Z") } });
  const past = await owner("GET", "/sales?to=2020-01-05");
  assert.deepEqual(past.data.sales.map((s: { memoNo: number }) => s.memoNo), [1]);
  assert.equal((await owner("GET", `/sales?from=${today}`)).data.sales.length, 2);
});

test("a cashier can sell, and nothing else", async () => {
  const roles = (await owner("GET", "/roles")).data;
  const roleId = roles.find((r: { name: string }) => r.name === "Cashier").id;
  assert.equal((await owner("POST", "/users", { username: "till", name: "Till", password: "till-password", roleId })).status, 201);
  assert.equal((await cashier("POST", "/auth/login", { username: "till", password: "till-password" })).status, 200);
  const mine = await cashier("POST", "/sales", sale());
  assert.equal(mine.status, 201);
  assert.deepEqual((await cashier("GET", "/sales?from=2020-01-01")).data.sales.map((s: { id: string }) => s.id), [mine.data.id]);
  for (const [method, path, body] of [
    ["GET", "/users"],
    ["GET", "/roles"],
    ["PATCH", "/business", { name: "Mine" }],
    ["POST", "/products", { name: "X", unitPrice: 1 }],
    ["POST", `/sales/${mine.data.id}/void`, { reason: "no" }],
  ] as const) {
    assert.equal((await cashier(method, path, body)).status, 403, `${method} ${path}`);
  }
});

test("a manager can't reach above their own access", async () => {
  const roles = (await owner("GET", "/roles")).data;
  const id = (name: string) => roles.find((r: { name: string }) => r.name === name).id;
  await owner("POST", "/users", { username: "manager", name: "M", password: "manager-password", roleId: id("Manager") });
  const manager = client();
  await manager("POST", "/auth/login", { username: "manager", password: "manager-password" });
  const boss = (await owner("GET", "/auth/me")).data.id;
  assert.equal((await manager("PATCH", `/users/${boss}`, { password: "taken-over-1" })).status, 403);
  assert.equal((await manager("POST", "/users", { username: "sneaky", name: "S", password: "sneaky-password", roleId: id("Owner") })).status, 403);
  assert.equal((await manager("POST", "/roles", { name: "Root", permissions: ["settings.manage"] })).status, 403);
});

test("a new password ends the old sessions", async () => {
  const till = (await owner("GET", "/users")).data.find((u: { username: string }) => u.username === "till");
  assert.equal((await owner("PATCH", `/users/${till.id}`, { password: "another-password" })).status, 200);
  assert.equal((await cashier("GET", "/auth/me")).status, 401);
});

test("one business can't see or touch another's data", async () => {
  const other = await prisma.business.create({ data: { name: "Other", roles: { create: { name: "Owner", permissions: [], isOwner: true } } }, include: { roles: true } });
  await prisma.user.create({ data: { businessId: other.id, roleId: other.roles[0].id, username: "other", name: "O", passwordHash: await bcrypt.hash("other-password", 4) } });
  const stranger = client();
  await stranger("POST", "/auth/login", { username: "other", password: "other-password" });
  assert.deepEqual((await stranger("GET", "/products?manage=true")).data, []);
  assert.deepEqual((await stranger("GET", "/sales?from=2000-01-01")).data.sales, []);
  assert.equal((await stranger("GET", "/users")).data.length, 1);
  const mine = (await owner("GET", "/business")).data;
  const [memo] = (await owner("GET", "/sales")).data.sales;
  const till = (await owner("GET", "/users")).data.find((u: { username: string }) => u.username === "till");
  for (const [method, path, body, status] of [
    ["PATCH", `/products/${tea}`, { unitPrice: 1 }, 404],
    ["DELETE", `/products/${tea}`, undefined, 404],
    ["POST", `/sales/${memo.id}/void`, { reason: "x" }, 409],
    ["PATCH", `/users/${till.id}`, { active: false }, 404],
    ["DELETE", `/business/categories/${mine.categories[0].id}`, undefined, 404],
    ["PATCH", `/business/payment-methods/${cash}`, { name: "Mine" }, 404],
    ["POST", "/products", { name: "Y", unitPrice: 1, categoryId: mine.categories[0].id }, 422],
    ["POST", "/sales", sale(), 409],
  ] as const) {
    assert.equal((await stranger(method, path, body)).status, status, `${method} ${path}`);
  }
});
