import assert from "node:assert/strict";
import { test } from "node:test";
import { dhakaDate, totals } from "../src/money.js";

test("totals in paisa, with discount and change", () => {
  assert.deepEqual(totals([{ unitPrice: 0.1, quantity: 3 }, { unitPrice: 110, quantity: 2 }], 0.3, 500), { subtotal: 220.3, total: 220, change: 280 });
});

test("the day is Dhaka's", () => {
  assert.equal(dhakaDate(new Date("2026-12-30T19:00:00Z")), "2026-12-31");
});
