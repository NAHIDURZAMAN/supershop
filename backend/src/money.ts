/**
 * Money is added up in the currency's smallest unit, so there are no rounding errors.
 * app/src/lib/money.ts repeats `lineTotal` and `totals` so that the till shows the same figures.
 */
export const toMinor = (amount: number, decimals: number) => Math.round(amount * 10 ** decimals);

export interface Line {
  unitPrice: number;
  /** Up to 3 decimals, for goods sold by weight. */
  quantity: number;
  /** Money off this line. */
  discount?: number;
}

/** Price x quantity less the line's discount, in the smallest unit. */
export const lineMinor = (l: Line, decimals: number) => Math.round(toMinor(l.unitPrice, decimals) * l.quantity) - toMinor(l.discount ?? 0, decimals);

export interface TotalsInput {
  lines: Line[];
  discount: number;
  /** Percent; 0 for no tax. */
  taxRate: number;
  /** True when prices already contain the tax. */
  taxInclusive: boolean;
  decimals: number;
}

export function totals({ lines, discount, taxRate, taxInclusive, decimals }: TotalsInput) {
  const unit = 10 ** decimals;
  const subtotal = lines.reduce((sum, l) => sum + lineMinor(l, decimals), 0);
  const base = subtotal - toMinor(discount, decimals);
  const tax = Math.round(taxInclusive ? base - base / (1 + taxRate / 100) : (base * taxRate) / 100);
  return { subtotal: subtotal / unit, tax: tax / unit, total: (taxInclusive ? base : base + tax) / unit };
}

/** "2026-12-30", the day in the business's time zone wherever the server runs. */
export const dateIn = (timeZone: string, at = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
