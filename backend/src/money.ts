/** Money is added up in whole paisa, so there are no rounding errors. */
export const toPaisa = (taka: number) => Math.round(taka * 100);

export interface PricedLine {
  unitPrice: number;
  quantity: number;
}

export function totals(lines: PricedLine[], discount: number, received: number) {
  const subtotal = lines.reduce((sum, l) => sum + toPaisa(l.unitPrice) * l.quantity, 0);
  const total = subtotal - toPaisa(discount);
  return { subtotal: subtotal / 100, total: total / 100, change: (toPaisa(received) - total) / 100 };
}

const dhaka = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit" });
/** "2026-12-30", the day in the shop wherever the server runs. */
export const dhakaDate = (at = new Date()) => dhaka.format(at);
