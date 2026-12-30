import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, type Sale, type User } from "@/api";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { MemoDialog } from "@/features/Memo";
import { useBusiness } from "@/lib/business";
import { errorMessage } from "@/lib/errors";
import { toMinor } from "@/lib/money";

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white px-4 py-3">
      <p className="truncate text-xs text-gray-500">{label}</p>
      <p className="text-xl font-bold tabular-nums text-gray-900">{value}</p>
    </div>
  );
}

/** Memos and totals. Those who may view all choose the dates; others see their own day. */
export function SalesPage({ user }: { user: User }) {
  const { business, t, has, money, number, date } = useBusiness();
  const all = user.permissions.includes("sales.view_all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sales, setSales] = useState<Sale[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Sale | null>(null);
  const [voiding, setVoiding] = useState<Sale | null>(null);
  const [reason, setReason] = useState("");
  const [voidError, setVoidError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setSales((await api.sales(from, to)).sales);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [from, to]);
  useEffect(() => void load(), [load]);

  const submitVoid = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.voidSale(voiding!.id, reason);
      setVoiding(null);
      setReason("");
      await load();
    } catch (err) {
      setVoidError(errorMessage(err));
    }
  };

  const good = sales.filter((s) => !s.voidedAt);
  const sum = (amounts: number[]) => amounts.reduce((s, a) => s + toMinor(a, business.decimals), 0) / 10 ** business.decimals;
  const methods = [...new Set([...business.paymentMethods.filter((m) => m.active).map((m) => m.name), ...good.map((s) => s.method)])];
  const sold = new Map<string, { quantity: number; amounts: number[] }>();
  for (const item of good.flatMap((s) => s.items)) {
    const row = sold.get(item.name) ?? { quantity: 0, amounts: [] };
    sold.set(item.name, { quantity: row.quantity + item.quantity, amounts: [...row.amounts, item.subtotal] });
  }
  const input = "rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-900";

  return (
    <div className="space-y-4">
      {all ? (
        <div className="flex flex-wrap items-center gap-2 text-sm text-gray-600">
          {t("From")} <input type="date" aria-label={t("From")} className={input} value={from} onChange={(e) => setFrom(e.target.value)} />
          {t("To")} <input type="date" aria-label={t("To")} className={input} value={to} onChange={(e) => setTo(e.target.value)} />
          <span className="text-xs">{t("Empty dates mean today.")}</span>
        </div>
      ) : (
        <p className="text-sm text-gray-600">{t("Your memos of today.")}</p>
      )}
      <Alert message={error} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
        <Stat label={t("Total sales")} value={money(sum(good.map((s) => s.total)))} />
        <Stat label={t("Memos")} value={number(good.length)} />
        {has("discounts") && <Stat label={t("Discounts")} value={money(sum(good.map((s) => s.discount)))} />}
        {has("tax") && <Stat label={business.taxName} value={money(sum(good.map((s) => s.tax)))} />}
        {methods.map((m) => (
          <Stat key={m} label={t(m)} value={money(sum(good.filter((s) => s.method === m).map((s) => s.total)))} />
        ))}
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
          <table className="w-full text-left text-sm text-gray-700">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500">
              <tr>
                {["Memo", "Date & time", "Cashier", "Paid by"].map((h) => (
                  <th key={h} className="px-3 py-2">{t(h)}</th>
                ))}
                <th className="px-3 py-2 text-right">{t("Total")}</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {sales.map((s) => (
                <tr key={s.id} className={s.voidedAt ? "opacity-50" : ""}>
                  <td className="px-3 py-2 font-semibold text-gray-900">#{s.memoNo}</td>
                  <td className="whitespace-nowrap px-3 py-2">{date(s.createdAt, true)}</td>
                  <td className="px-3 py-2">{s.cashier}</td>
                  <td className="px-3 py-2">{s.voidedAt ? `${t("VOID")}: ${s.voidReason}` : t(s.method)}</td>
                  <td className={`px-3 py-2 text-right font-medium tabular-nums ${s.voidedAt ? "line-through" : "text-gray-900"}`}>{money(s.total)}</td>
                  <td className="px-3 py-2 text-right">
                    <Button variant="ghost" className="py-1" onClick={() => setOpen(s)}>{t("View")}</Button>
                  </td>
                </tr>
              ))}
              {sales.length === 0 && (
                <tr><td colSpan={6} className="px-3 py-8 text-center text-gray-500">{t("No sales in this period.")}</td></tr>
              )}
            </tbody>
          </table>
        </section>

        <section className="rounded-lg border border-gray-200 bg-white">
          <h2 className="border-b border-gray-200 px-4 py-3 text-sm font-semibold text-gray-900">{t("Products sold")}</h2>
          <ul className="divide-y divide-gray-100 text-sm">
            {[...sold].sort((a, b) => b[1].quantity - a[1].quantity).map(([name, row]) => (
              <li key={name} className="flex gap-3 px-4 py-2 text-gray-700">
                <span className="min-w-0 flex-1 break-words">{name}</span>
                <span className="tabular-nums">× {number(row.quantity)}</span>
                <span className="w-24 text-right font-medium tabular-nums text-gray-900">{money(sum(row.amounts))}</span>
              </li>
            ))}
            {sold.size === 0 && <li className="px-4 py-6 text-center text-gray-500">{t("Nothing yet.")}</li>}
          </ul>
        </section>
      </div>

      {open && (
        <MemoDialog sale={open} onClose={() => setOpen(null)}>
          {user.permissions.includes("sales.void") && !open.voidedAt && (
            <Button variant="danger" className="mr-auto" onClick={() => { setVoiding(open); setOpen(null); setVoidError(null); }}>
              {t("Void memo")}
            </Button>
          )}
        </MemoDialog>
      )}
      {voiding && (
        <Modal open title={`${t("Void memo")} #${voiding.memoNo}`} onClose={() => setVoiding(null)}>
          <form onSubmit={submitVoid} className="space-y-4">
            <p className="text-sm text-gray-600">{t("The memo stays in the list but no longer counts. This can't be undone.")}</p>
            <Alert message={voidError} />
            <TextField label={t("Reason")} autoFocus required maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setVoiding(null)}>{t("Cancel")}</Button>
              <Button type="submit" variant="danger">{t("Void memo")}</Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
