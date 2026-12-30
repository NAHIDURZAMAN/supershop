import assert from "node:assert/strict";
import { test } from "node:test";
import { dateIn, totals } from "../src/money.js";

const base = { lines: [{ unitPrice: 0.1, quantity: 3 }, { unitPrice: 110, quantity: 2 }], discount: 0.3, taxRate: 0, taxInclusive: false, decimals: 2 };

test("no rounding errors", () => assert.deepEqual(totals(base), { subtotal: 220.3, tax: 0, total: 220 }));
test("tax on top, after the discount", () => assert.deepEqual(totals({ ...base, taxRate: 7.5 }), { subtotal: 220.3, tax: 16.5, total: 236.5 }));
test("tax included in the price", () => assert.deepEqual(totals({ ...base, taxRate: 10, taxInclusive: true }), { subtotal: 220.3, tax: 20, total: 220 }));
test("three decimals and none", () => {
  assert.equal(totals({ ...base, lines: [{ unitPrice: 1.005, quantity: 3 }], discount: 0, decimals: 3 }).total, 3.015);
  assert.equal(totals({ ...base, lines: [{ unitPrice: 99, quantity: 1 }], discount: 0, taxRate: 5, decimals: 0 }).total, 104);
});
test("the day is the business's", () => {
  const at = new Date("2026-12-30T19:00:00Z");
  assert.equal(dateIn("Asia/Dhaka", at), "2026-12-31");
  assert.equal(dateIn("America/New_York", at), "2026-12-30");
});
test("weighed goods and line discounts", () => {
  const lines = [{ unitPrice: 120, quantity: 1.25, discount: 10 }, { unitPrice: 99.99, quantity: 0.333 }];
  assert.equal(totals({ ...base, lines, discount: 0 }).total, 173.3);
});
