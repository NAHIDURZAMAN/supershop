import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Minus, Plus, Trash2, UtensilsCrossed } from "lucide-react";
import { api, ApiError, type Product, type Sale, type User } from "@/api";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Spinner } from "@/components/ui/Spinner";
import { changeQuantity, setQuantity, type Quantities } from "@/features/calc";
import { MemoDialog } from "@/features/Memo";
import { ProductPanel } from "@/features/ProductPanel";
import { StepButton } from "@/features/StepButton";
import { useBusiness } from "@/lib/business";
import { errorMessage } from "@/lib/errors";
import { latinDigits, parseAmount, toMinor, totals } from "@/lib/money";

const INPUT = "w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-200";

/** The counter: pick food on the left, take the money and make the memo on the right. */
export function CashierPage({ active, user }: { active: boolean; user: User }) {
  const { business, reload, t, has, money } = useBusiness();
  const [menu, setMenu] = useState<Product[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const shown = useRef<Product[]>([]);
  const picked = useRef<Quantities>({});
  const [error, setError] = useState<string | null>(null);
  const [saleError, setSaleError] = useState<string | null>(null);
  const [quantities, setQuantities] = useState<Quantities>({});
  const [discountText, setDiscountText] = useState("");
  const [receivedText, setReceivedText] = useState("");
  const [methodId, setMethodId] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [memo, setMemo] = useState<Sale | null>(null);
  picked.current = quantities;
  const methods = business.paymentMethods.filter((m) => m.active);
  const method = methods.find((m) => m.id === methodId) ?? methods[0];
  // Stays the same until the sale is through, so trying again can't charge twice.
  const clientKey = useRef(newKey());

  /** Reads prices and settings again, and says so if something in the cart changed. */
  const load = useCallback(async () => {
    try {
      const [items] = await Promise.all([api.products(), reload()]);
      const inCart = shown.current.filter((p) => p.id in picked.current);
      const changed = inCart.some((p) => items.find((i) => i.id === p.id)?.unitPrice !== p.unitPrice);
      shown.current = items;
      setMenu(items);
      setError(null);
      if (!changed) return;
      setNotice("Prices or products in this memo have changed. Check the total.");
      setQuantities((q) => Object.fromEntries(Object.entries(q).filter(([id]) => items.some((i) => i.id === id))));
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [reload]);
  // Again each time the counter is opened, and every minute: prices may have changed.
  useEffect(() => {
    if (!active) return;
    void load();
    const timer = window.setInterval(() => void load(), 60_000);
    return () => window.clearInterval(timer);
  }, [active, load]);

  const lines = useMemo(() => (menu ?? []).filter((p) => p.id in quantities).map((p) => ({ product: p, unitPrice: p.unitPrice, quantity: quantities[p.id] })), [menu, quantities]);
  const { decimals } = business;
  const mayDiscount = has("discounts") && user.permissions.includes("sales.discount");
  const discount = mayDiscount ? parseAmount(discountText, business.numberLocale) : 0;
  const taxRate = has("tax") ? business.taxRate : 0;
  const bill = totals({ lines, discount: discount ?? 0, taxRate, taxInclusive: business.taxInclusive, decimals });
  const received = parseAmount(receivedText, business.numberLocale);
  const paid = method?.isCash && receivedText.trim() !== "" ? received : bill.total;
  const change = paid === null ? 0 : (toMinor(paid, decimals) - toMinor(bill.total, decimals)) / 10 ** decimals;
  const problem =
    discount === null || received === null ? t("Enter amounts as numbers.")
    : toMinor(discount, decimals) > toMinor(bill.subtotal, decimals) ? t("The discount is more than the bill.")
    : change < 0 ? `${money(-change)} ${t("still to be paid.")}`
    : null;

  const clear = () => {
    setQuantities({});
    setDiscountText("");
    setReceivedText("");
    setMethodId("");
    setNotice(null);
    setCustomerName("");
    setCustomerPhone("");
    setSaleError(null);
    clientKey.current = newKey();
  };

  const sell = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || problem || lines.length === 0 || !method) return;
    setBusy(true);
    setSaleError(null);
    try {
      const sale = await api.sell({
        clientKey: clientKey.current,
        items: lines.map((l) => ({ id: l.product.id, quantity: l.quantity })),
        total: bill.total,
        discount: discount!,
        methodId: method.id,
        received: paid!,
        customerName,
        customerPhone,
      });
      clear();
      setMemo(sale);
    } catch (err) {
      setSaleError(errorMessage(err));
      // The first attempt did get through: another press is then a new memo, on purpose.
      if (err instanceof ApiError && err.code === "ALREADY_SAVED") clientKey.current = newKey();
      void load();
    } finally {
      setBusy(false);
    }
  };

  if (!menu) return error ? <Alert message={error} /> : <div className="flex justify-center py-10"><Spinner /></div>;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
      {menu.length === 0 ? (
        <EmptyState icon={<UtensilsCrossed className="h-8 w-8" />} title={t("No products yet. Add them under Products.")} />
      ) : (
        <ProductPanel products={menu} quantities={quantities} onChange={(id, by) => setQuantities((q) => changeQuantity(q, id, by))} onClear={clear} />
      )}

      <form onSubmit={sell} className="rounded-lg border border-gray-200 bg-white lg:sticky lg:top-4">
        <h2 className="border-b border-gray-200 px-4 py-3 text-base font-semibold text-gray-900">{t("Current memo")}</h2>
        {lines.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-gray-500">{t("Click a product to add it.")}</p>
        ) : (
          <ul className="max-h-[38vh] divide-y divide-gray-100 overflow-y-auto">
            {lines.map(({ product: food, quantity }) => (
              <li key={food.id} className="flex items-center gap-2 px-4 py-2">
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-medium text-gray-900">{food.name}</p>
                  <p className="text-xs tabular-nums text-gray-500">{money(food.unitPrice)} × {quantity}</p>
                </div>
                <StepButton label={`${t("Less")} ${food.name}`} disabled={false} onClick={() => setQuantities((q) => changeQuantity(q, food.id, -1))}>
                  <Minus className="h-4 w-4" />
                </StepButton>
                <input
                  aria-label={`${t("Qty")} ${food.name}`}
                  inputMode="numeric"
                  value={quantity}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => {
                    const n = Number(latinDigits(e.target.value));
                    if (n >= 1) setQuantities((q) => setQuantity(q, food.id, n));
                  }}
                  className="w-12 rounded-md border border-gray-300 bg-white py-1 text-center text-sm tabular-nums text-gray-900"
                />
                <StepButton label={`${t("More")} ${food.name}`} disabled={false} onClick={() => setQuantities((q) => changeQuantity(q, food.id, 1))}>
                  <Plus className="h-4 w-4" />
                </StepButton>
                <span className="w-16 text-right text-sm font-semibold tabular-nums text-gray-900">{money((toMinor(food.unitPrice, decimals) * quantity) / 10 ** decimals)}</span>
                <button type="button" aria-label={`${t("Remove")} ${food.name}`} onClick={() => setQuantities((q) => setQuantity(q, food.id, 0))} className="rounded p-1 text-gray-400 hover:text-red-600">
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="space-y-3 border-t border-gray-200 p-4">
          {has("customers") && (
            <div className="grid grid-cols-2 gap-2">
              <input className={INPUT} placeholder={t("Customer name")} aria-label={t("Customer name")} maxLength={80} value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
              <input className={INPUT} placeholder={t("Phone")} aria-label={t("Phone")} inputMode="tel" maxLength={30} value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} />
            </div>
          )}
          {mayDiscount && (
            <label className="flex items-center justify-between gap-3 text-sm text-gray-700">
              {t("Discount")}
              <input className={`${INPUT} !w-32 text-right`} inputMode="decimal" placeholder="0" value={discountText} onChange={(e) => setDiscountText(e.target.value)} />
            </label>
          )}
          {taxRate > 0 && (
            <div className="flex justify-between text-sm text-gray-600">
              <span>{business.taxInclusive ? `${t("Includes")} ` : ""}{business.taxName} {taxRate}%</span>
              <span className="tabular-nums">{money(bill.tax)}</span>
            </div>
          )}
          <div className="flex items-baseline justify-between">
            <span className="text-sm font-medium text-gray-700">{t("Total")}</span>
            <span className="text-3xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">{money(bill.total)}</span>
          </div>
          <div className="grid grid-cols-4 gap-1" role="group" aria-label={t("Payment method")}>
            {methods.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={method?.id === m.id}
                onClick={() => setMethodId(m.id)}
                className={`truncate rounded-md border px-1 py-1.5 text-sm font-medium ${method?.id === m.id ? "border-violet-600 bg-violet-600 text-white" : "border-gray-300 text-gray-700 hover:border-violet-300"}`}
              >
                {t(m.name)}
              </button>
            ))}
          </div>
          {method?.isCash && (
            <>
              <label className="flex items-center justify-between gap-3 text-sm text-gray-700">
                {t("Cash received")}
                <input className={`${INPUT} !w-32 text-right`} inputMode="decimal" placeholder={t("Exact")} value={receivedText} onChange={(e) => setReceivedText(e.target.value)} />
              </label>
              <div className="flex justify-between text-sm font-semibold text-gray-900">
                <span>{t("Change")}</span>
                <span className="tabular-nums">{money(Math.max(change, 0))}</span>
              </div>
            </>
          )}
          {notice && <p role="status" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-gray-800">{t(notice)}</p>}
          <Alert message={lines.length > 0 ? (problem ?? saleError) : saleError} />
          <Button type="submit" className="w-full py-3 text-base" disabled={busy || !!problem || lines.length === 0 || !method}>
            {busy ? t("Saving…") : t("Complete sale & memo")}
          </Button>
        </div>
      </form>

      {memo && <MemoDialog sale={memo} title={`${t("Sale done")} — ${t("Memo")} #${memo.memoNo}`} onClose={() => setMemo(null)} />}
    </div>
  );
}

/** A random UUID. `crypto.randomUUID` exists only over HTTPS or localhost, and tills use plain http on the LAN. */
function newKey() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
