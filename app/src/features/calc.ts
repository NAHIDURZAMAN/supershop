import type { Product, ProductField } from "@/api";

/** Lower case, single spaces for punctuation, and one spelling (NFC) for letters that keyboards type in two ways. */
const searchable = (text: string) => text.normalize("NFC").replace(/[\u200c\u200d]/g, "").replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").toLowerCase();

/** Every word of the query is in the name, codes, search words or product fields. English counts from the start of a word: "tea" isn't "steam". */
export function matchesSearch(product: Pick<Product, "name" | "searchText" | "attributes"> & Partial<Pick<Product, "sku" | "barcode" | "variant">>, query: string, fields: ProductField[] = []): boolean {
  const extra = fields.map((f) => product.attributes[f.id] ?? "").join(" ");
  const text = searchable(` ${product.name} ${product.variant ?? ""} ${product.sku ?? ""} ${product.barcode ?? ""} ${product.searchText} ${extra}`);
  return searchable(query).split(" ").every((word) => text.includes(/^[a-z]/.test(word) ? ` ${word}` : word));
}

/** "Shirt - L" for a variant, else the product's name. */
export function fullName(product: Product, all: Product[]) {
  const parent = product.parentId ? all.find((p) => p.id === product.parentId) : null;
  return parent ? `${parent.name} - ${product.variant}` : product.name;
}
