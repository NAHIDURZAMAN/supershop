/** Money is added up in the currency's smallest unit. `lineMinor` and `totals` repeat backend/src/money.ts: keep them the same. */
export const toMinor = (amount: number, decimals: number) => Math.round(amount * 10 ** decimals);

interface Line {
  unitPrice: number;
  quantity: number;
  discount?: number;
}
export const lineMinor = (l: Line, decimals: number) => Math.round(toMinor(l.unitPrice, decimals) * l.quantity) - toMinor(l.discount ?? 0, decimals);

export function totals({ lines, discount, taxRate, taxInclusive, decimals }: { lines: Line[]; discount: number; taxRate: number; taxInclusive: boolean; decimals: number }) {
  const unit = 10 ** decimals;
  const subtotal = lines.reduce((sum, l) => sum + lineMinor(l, decimals), 0);
  const base = subtotal - toMinor(discount, decimals);
  const tax = Math.round(taxInclusive ? base - base / (1 + taxRate / 100) : (base * taxRate) / 100);
  return { subtotal: subtotal / unit, tax: tax / unit, total: (taxInclusive ? base : base + tax) / unit };
}

/** Bengali and Arabic digits as 0-9. */
export const latinDigits = (text: string) => text.replace(/[\u09e6-\u09ef\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - (d < "\u0700" ? 0x0660 : 0x09e6)));

/** A typed amount; empty is 0, anything that isn't an amount is null. In some countries the comma is the decimal mark. */
export function parseAmount(text: string, locale: string): number | null {
  const commaDecimal = locale === "de-DE" || locale === "fr-FR";
  const plain = latinDigits(text.trim());
  const clean = commaDecimal ? plain.replace(/[.\s](?=\d{3}(\D|$))/g, "").replace(",", ".") : plain.replace(/,/g, "");
  return clean === "" ? 0 : /^\d*\.?\d{1,3}$|^\d+\.?$/.test(clean) ? Number(clean) : null;
}

/** A random UUID. `crypto.randomUUID` exists only over HTTPS or localhost, and tills use plain http on the LAN. */
export function newKey() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
