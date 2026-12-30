import type { FoodItem } from "@/api";

/** Money is added up in whole paisa, so there are no rounding errors. */

export const MAX_QUANTITY = 9999;
export const MAX_PRICE = 99_999.99;

/** Selected items: item id → quantity (1 or more). An item that isn't selected has no entry. */
export type Quantities = Readonly<Record<string, number>>;

export interface Bill {
  lines: { food: FoodItem; quantity: number; subtotal: number }[];
  total: number;
}

export const toPaisa = (bdt: number) => Math.round(bdt * 100);

/** Sets an item's quantity; below 1 the item is no longer selected. */
export function setQuantity(quantities: Quantities, id: string, quantity: number): Quantities {
  if (quantity >= 1) {
    const next = Math.min(MAX_QUANTITY, Math.trunc(quantity));
    return quantities[id] === next ? quantities : { ...quantities, [id]: next };
  }
  if (!(id in quantities)) return quantities;
  const { [id]: _removed, ...rest } = quantities;
  return rest;
}

/** Adds to (or, with a negative number, takes from) an item's quantity. */
export const changeQuantity = (quantities: Quantities, id: string, by: number): Quantities => setQuantity(quantities, id, (quantities[id] ?? 0) + by);

/** The bill, with its lines in menu order. */
export function calculateBill(menu: readonly FoodItem[], quantities: Quantities): Bill {
  const lines = menu
    .filter((food) => food.id in quantities)
    .map((food) => ({ food, quantity: quantities[food.id], subtotal: (toPaisa(food.unitPrice) * quantities[food.id]) / 100 }));
  return { lines, total: lines.reduce((sum, l) => sum + toPaisa(l.subtotal), 0) / 100 };
}

/** Bengali digits as 0–9. */
export const latinDigits = (text: string) => text.replace(/[\u09e6-\u09ef]/g, (d) => String(d.charCodeAt(0) - 0x09e6));

/** A typed price ("16", "12.50", "1,200", Bengali digits) in BDT, or null when it isn't a valid price. */
export function parsePrice(text: string): number | null {
  const plain = latinDigits(text.trim()).replace(/,/g, "");
  const price = /^\d+(\.\d{1,2})?$/.test(plain) ? Number(plain) : 0;
  return price > 0 && price <= MAX_PRICE ? price : null;
}

/** ৳336, ৳1,23,456 or ৳12.50 */
export const formatBdt = (amount: number) =>
  `৳${amount.toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2 })}`;

/** Lower case, single spaces for punctuation, and one spelling (NFC) for letters that keyboards type in two ways. */
const searchable = (text: string) =>
  text.normalize("NFC").replace(/[\u200c\u200d]/g, "").replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").toLowerCase();

/** Every word of the query appears in the food's name or its English search words. English counts from the start of a word: "tea" isn't "steam". */
export function matchesSearch(food: Pick<FoodItem, "name" | "nameEn">, query: string): boolean {
  const text = searchable(` ${food.name} ${food.nameEn}`);
  return searchable(query)
    .split(" ")
    .every((word) => text.includes(/^[a-z]/.test(word) ? ` ${word}` : word));
}
