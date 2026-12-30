import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Minus, Plus, Trash2, UtensilsCrossed } from "lucide-react";
import { api, METHODS, type FoodItem, type Method, type Sale, type Shop } from "@/api";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Spinner } from "@/components/ui/Spinner";
import { calculateBill, changeQuantity, formatBdt, latinDigits, setQuantity, toPaisa, type Quantities } from "@/features/calc";
import { MemoDialog } from "@/features/Memo";
import { MenuPanel } from "@/features/MenuPanel";
import { StepButton } from "@/features/StepButton";
import { errorMessage } from "@/lib/errors";

/** A typed amount (Bengali digits too); empty is 0, anything else that isn't an amount is null. */
function amount(text: string): number | null {
  const plain = latinDigits(text.trim()).replace(/,/g, "");
  return plain === "" ? 0 : /^\d+(\.\d{1,2})?$/.test(plain) ? Number(plain) : null;
}

const INPUT = "w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-200";

/** The counter: pick food on the left, take the money and make the memo on the right. */
export function CashierPage({ active }: { active: boolean }) {
  const [menu, setMenu] = useState<FoodItem[] | null>(null);
  const [shop, setShop] = useState<Shop | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saleError, setSaleError] = useState<string | null>(null);
  const [quantities, setQuantities] = useState<Quantities>({});
  const [discountText, setDiscountText] = useState("");
  const [receivedText, setReceivedText] = useState("");
  const [method, setMethod] = useState<Method>("CASH");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [memo, setMemo] = useState<Sale | null>(null);
  // Stays the same until the sale is through, so trying again can't charge twice.
  const clientKey = useRef(newKey());

  const load = useCallback(async () => {
    try {
      const [items, details] = await Promise.all([api.menu(), api.shop()]);
      setMenu(items);
      setShop(details);
      setError(null);
      setQuantities((q) => Object.fromEntries(Object.entries(q).filter(([id]) => items.some((i) => i.id === id))));
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);
  // Again each time the counter is opened, and every minute: prices may have changed.
  useEffect(() => {
    if (!active) return;
    void load();
    const timer = window.setInterval(() => void load(), 60_000);
    return () => window.clearInterval(timer);
  }, [active, load]);

  const bill = useMemo(() => calculateBill(menu ?? [], quantities), [menu, quantities]);
  const discount = amount(discountText);
  const total = (toPaisa(bill.total) - toPaisa(discount ?? 0)) / 100;
  const received = amount(receivedText);
  const paid = method === "CASH" && receivedText.trim() !== "" ? received : total;
  const change = paid === null ? 0 : (toPaisa(paid) - toPaisa(total)) / 100;
  const problem =
    discount === null || received === null ? "Enter amounts as numbers." : total < 0 ? "The discount is more than the bill." : change < 0 ? `${formatBdt(-change)} still to be paid.` : null;

  const clear = () => {
    setQuantities({});
    setDiscountText("");
    setReceivedText("");
    setMethod("CASH");
    setCustomerName("");
    setCustomerPhone("");
    setSaleError(null);
    clientKey.current = newKey();
  };

  const sell = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || problem || bill.lines.length === 0) return;
    setBusy(true);
    setSaleError(null);
    try {
      const sale = await api.sell({
        clientKey: clientKey.current,
        items: bill.lines.map((l) => ({ id: l.food.id, quantity: l.quantity })),
        total,
        discount: discount!,
        method,
        received: paid!,
        customerName,
        customerPhone,
      });
      clear();
      setMemo(sale);
    } catch (err) {
      setSaleError(errorMessage(err));
      void load();
    } finally {
      setBusy(false);
    }
  };

  if (!menu) return error ? <Alert message={error} /> : <div className="flex justify-center py-10"><Spinner /></div>;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
      {menu.length === 0 ? (
        <EmptyState icon={<UtensilsCrossed className="h-8 w-8" />} title="The menu is empty. An admin can add food under Menu." />
      ) : (
        <MenuPanel menu={menu} quantities={quantities} onChange={(id, by) => setQuantities((q) => changeQuantity(q, id, by))} onClear={clear} />
      )}

      <form onSubmit={sell} className="rounded-lg border border-gray-200 bg-white lg:sticky lg:top-4">
        <h2 className="border-b border-gray-200 px-4 py-3 text-base font-semibold text-gray-900">Current memo</h2>
        {bill.lines.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-gray-500">Click a food to add it.</p>
        ) : (
          <ul className="max-h-[38vh] divide-y divide-gray-100 overflow-y-auto">
            {bill.lines.map(({ food, quantity, subtotal }) => (
              <li key={food.id} className="flex items-center gap-2 px-4 py-2">
                <div className="min-w-0 flex-1">
                  <p lang="bn" className="break-words text-sm font-medium text-gray-900">{food.name}</p>
                  <p className="text-xs tabular-nums text-gray-500">{formatBdt(food.unitPrice)} × {quantity}</p>
                </div>
                <StepButton label={`Less ${food.name}`} disabled={false} onClick={() => setQuantities((q) => changeQuantity(q, food.id, -1))}>
                  <Minus className="h-4 w-4" />
                </StepButton>
                <input
                  aria-label={`Quantity of ${food.name}`}
                  inputMode="numeric"
                  value={quantity}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => {
                    const n = Number(latinDigits(e.target.value));
                    if (n >= 1) setQuantities((q) => setQuantity(q, food.id, n));
                  }}
                  className="w-12 rounded-md border border-gray-300 bg-white py-1 text-center text-sm tabular-nums text-gray-900"
                />
                <StepButton label={`More ${food.name}`} disabled={false} onClick={() => setQuantities((q) => changeQuantity(q, food.id, 1))}>
                  <Plus className="h-4 w-4" />
                </StepButton>
                <span className="w-16 text-right text-sm font-semibold tabular-nums text-gray-900">{formatBdt(subtotal)}</span>
                <button type="button" aria-label={`Remove ${food.name}`} onClick={() => setQuantities((q) => setQuantity(q, food.id, 0))} className="rounded p-1 text-gray-400 hover:text-red-600">
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="space-y-3 border-t border-gray-200 p-4">
          <div className="grid grid-cols-2 gap-2">
            <input className={INPUT} placeholder="Customer name" aria-label="Customer name" maxLength={80} value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
            <input className={INPUT} placeholder="Phone" aria-label="Customer phone" inputMode="tel" maxLength={30} value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} />
          </div>
          <label className="flex items-center justify-between gap-3 text-sm text-gray-700">
            Discount
            <input className={`${INPUT} !w-32 text-right`} inputMode="decimal" placeholder="0" value={discountText} onChange={(e) => setDiscountText(e.target.value)} />
          </label>
          <div className="flex items-baseline justify-between">
            <span className="text-sm font-medium text-gray-700">Total</span>
            <span className="text-3xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">{formatBdt(total)}</span>
          </div>
          <div className="grid grid-cols-4 gap-1" role="group" aria-label="Payment method">
            {(Object.keys(METHODS) as Method[]).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={method === m}
                onClick={() => setMethod(m)}
                className={`rounded-md border py-1.5 text-sm font-medium ${method === m ? "border-violet-600 bg-violet-600 text-white" : "border-gray-300 text-gray-700 hover:border-violet-300"}`}
              >
                {METHODS[m]}
              </button>
            ))}
          </div>
          {method === "CASH" && (
            <>
              <label className="flex items-center justify-between gap-3 text-sm text-gray-700">
                Cash received
                <input className={`${INPUT} !w-32 text-right`} inputMode="decimal" placeholder="Exact" value={receivedText} onChange={(e) => setReceivedText(e.target.value)} />
              </label>
              <div className="flex justify-between text-sm font-semibold text-gray-900">
                <span>Change</span>
                <span className="tabular-nums">{formatBdt(Math.max(change, 0))}</span>
              </div>
            </>
          )}
          <Alert message={bill.lines.length > 0 ? (problem ?? saleError) : saleError} />
          <Button type="submit" className="w-full py-3 text-base" disabled={busy || !!problem || bill.lines.length === 0}>
            {busy ? "Saving…" : "Complete sale & memo"}
          </Button>
        </div>
      </form>

      {memo && shop && <MemoDialog sale={memo} shop={shop} title={`Sale done — memo #${memo.memoNo}`} onClose={() => setMemo(null)} />}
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
