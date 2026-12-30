/**
 * Money is added up in the currency's smallest unit, so there are no rounding errors.
 * app/src/lib/money.ts repeats `totals` so that the till shows the same figures.
 */
export const toMinor = (amount: number, decimals: number) => Math.round(amount * 10 ** decimals);

export interface TotalsInput {
  lines: { unitPrice: number; quantity: number }[];
  discount: number;
  /** Percent; 0 for no tax. */
  taxRate: number;
  /** True when prices already contain the tax. */
  taxInclusive: boolean;
  decimals: number;
}

export function totals({ lines, discount, taxRate, taxInclusive, decimals }: TotalsInput) {
  const unit = 10 ** decimals;
  const subtotal = lines.reduce((sum, l) => sum + toMinor(l.unitPrice, decimals) * l.quantity, 0);
  const base = subtotal - toMinor(discount, decimals);
  const tax = Math.round(taxInclusive ? base - base / (1 + taxRate / 100) : (base * taxRate) / 100);
  return { subtotal: subtotal / unit, tax: tax / unit, total: (taxInclusive ? base : base + tax) / unit };
}

/** "2026-12-30", the day in the business's time zone wherever the server runs. */
export const dateIn = (timeZone: string, at = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
