import type { Product, ProductField } from "@/api";

export const MAX_QUANTITY = 9999;

/** Selected products: id and quantity (1 or more). */
export type Quantities = Readonly<Record<string, number>>;

/** Sets a quantity; below 1 the product is no longer selected. */
export function setQuantity(quantities: Quantities, id: string, quantity: number): Quantities {
  if (quantity >= 1) {
    const next = Math.min(MAX_QUANTITY, Math.trunc(quantity));
    return quantities[id] === next ? quantities : { ...quantities, [id]: next };
  }
  if (!(id in quantities)) return quantities;
  const { [id]: _removed, ...rest } = quantities;
  return rest;
}

export const changeQuantity = (quantities: Quantities, id: string, by: number) => setQuantity(quantities, id, (quantities[id] ?? 0) + by);

/** Lower case, single spaces for punctuation, and one spelling (NFC) for letters that keyboards type in two ways. */
const searchable = (text: string) => text.normalize("NFC").replace(/[\u200c\u200d]/g, "").replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").toLowerCase();

/** Every word of the query is in the name, search words or product fields. English counts from the start of a word: "tea" isn't "steam". */
export function matchesSearch(product: Pick<Product, "name" | "searchText" | "attributes">, query: string, fields: ProductField[] = []): boolean {
  const extra = fields.map((f) => product.attributes[f.id] ?? "").join(" ");
  const text = searchable(` ${product.name} ${product.searchText} ${extra}`);
  return searchable(query)
    .split(" ")
    .every((word) => text.includes(/^[a-z]/.test(word) ? ` ${word}` : word));
}
