/** Money is added up in the currency's smallest unit. `totals` repeats backend/src/money.ts: keep them the same. */
export const toMinor = (amount: number, decimals: number) => Math.round(amount * 10 ** decimals);

export function totals({ lines, discount, taxRate, taxInclusive, decimals }: { lines: { unitPrice: number; quantity: number }[]; discount: number; taxRate: number; taxInclusive: boolean; decimals: number }) {
  const unit = 10 ** decimals;
  const subtotal = lines.reduce((sum, l) => sum + toMinor(l.unitPrice, decimals) * l.quantity, 0);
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
  return clean === "" ? 0 : /^\d+(\.\d{1,3})?$/.test(clean) ? Number(clean) : null;
}
