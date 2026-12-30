import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, METHODS, type Method, type Sale, type Shop, type User } from "@/api";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { formatBdt, toPaisa } from "@/features/calc";
import { MemoDialog } from "@/features/Memo";
import { errorMessage } from "@/lib/errors";

const sum = (sales: Sale[]) => sales.reduce((s, x) => s + toPaisa(x.total), 0) / 100;
const time = (at: string) => new Date(at).toLocaleTimeString("en-GB", { timeZone: "Asia/Dhaka", hour: "2-digit", minute: "2-digit", hour12: true });

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white px-4 py-3">
      <p className="text-xs text-gray-500">{label}</p>
      <p className="text-xl font-bold tabular-nums text-gray-900">{value}</p>
    </div>
  );
}

/** Memos and totals. Admins choose the dates and can void; cashiers see their own day. */
export function SalesPage({ user }: { user: User }) {
  const admin = user.role === "ADMIN";
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sales, setSales] = useState<Sale[]>([]);
  const [shop, setShop] = useState<Shop | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Sale | null>(null);
  const [voiding, setVoiding] = useState<Sale | null>(null);
  const [reason, setReason] = useState("");
  const [voidError, setVoidError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [result, details] = await Promise.all([api.sales(from, to), api.shop()]);
      setSales(result.sales);
      setShop(details);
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
  const foods = new Map<string, { quantity: number; paisa: number }>();
  for (const item of good.flatMap((s) => s.items)) {
    const row = foods.get(item.name) ?? { quantity: 0, paisa: 0 };
    foods.set(item.name, { quantity: row.quantity + item.quantity, paisa: row.paisa + toPaisa(item.subtotal) });
  }
  const date = "rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-900";

  return (
    <div className="space-y-4">
      {admin ? (
        <div className="flex flex-wrap items-center gap-2 text-sm text-gray-600">
          From <input type="date" aria-label="From date" className={date} value={from} onChange={(e) => setFrom(e.target.value)} />
          To <input type="date" aria-label="To date" className={date} value={to} onChange={(e) => setTo(e.target.value)} />
          <span className="text-xs">Empty dates mean today.</span>
        </div>
      ) : (
        <p className="text-sm text-gray-600">Your memos of today.</p>
      )}
      <Alert message={error} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <Stat label="Total sales" value={formatBdt(sum(good))} />
        <Stat label="Memos" value={good.length} />
        {(Object.keys(METHODS) as Method[]).map((m) => (
          <Stat key={m} label={METHODS[m]} value={formatBdt(sum(good.filter((s) => s.method === m)))} />
        ))}
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
          <table className="w-full text-left text-sm text-gray-700">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500">
              <tr>
                {["Memo", "Date & time", "Cashier", "Paid by"].map((h) => <th key={h} className="px-3 py-2">{h}</th>)}
                <th className="px-3 py-2 text-right">Total</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {sales.map((s) => (
                <tr key={s.id} className={s.voidedAt ? "opacity-50" : ""}>
                  <td className="px-3 py-2 font-semibold text-gray-900">#{s.memoNo}</td>
                  <td className="whitespace-nowrap px-3 py-2">{s.date} {time(s.createdAt)}</td>
                  <td className="px-3 py-2">{s.cashier}</td>
                  <td className="px-3 py-2">{s.voidedAt ? `Void: ${s.voidReason}` : METHODS[s.method]}</td>
                  <td className={`px-3 py-2 text-right font-medium tabular-nums ${s.voidedAt ? "line-through" : "text-gray-900"}`}>{formatBdt(s.total)}</td>
                  <td className="px-3 py-2 text-right">
                    <Button variant="ghost" className="py-1" onClick={() => setOpen(s)}>View</Button>
                  </td>
                </tr>
              ))}
              {sales.length === 0 && (
                <tr><td colSpan={6} className="px-3 py-8 text-center text-gray-500">No sales in this period.</td></tr>
              )}
            </tbody>
          </table>
        </section>

        <section className="rounded-lg border border-gray-200 bg-white">
          <h2 className="border-b border-gray-200 px-4 py-3 text-sm font-semibold text-gray-900">Food sold</h2>
          <ul className="divide-y divide-gray-100 text-sm">
            {[...foods].sort((a, b) => b[1].quantity - a[1].quantity).map(([name, f]) => (
              <li key={name} className="flex gap-3 px-4 py-2 text-gray-700">
                <span lang="bn" className="min-w-0 flex-1 break-words">{name}</span>
                <span className="tabular-nums">× {f.quantity}</span>
                <span className="w-20 text-right font-medium tabular-nums text-gray-900">{formatBdt(f.paisa / 100)}</span>
              </li>
            ))}
            {foods.size === 0 && <li className="px-4 py-6 text-center text-gray-500">Nothing yet.</li>}
          </ul>
        </section>
      </div>

      {open && shop && (
        <MemoDialog sale={open} shop={shop} onClose={() => setOpen(null)}>
          {admin && !open.voidedAt && (
            <Button variant="danger" className="mr-auto" onClick={() => { setVoiding(open); setOpen(null); setVoidError(null); }}>
              Void memo
            </Button>
          )}
        </MemoDialog>
      )}
      {voiding && (
        <Modal open title={`Void memo #${voiding.memoNo}`} onClose={() => setVoiding(null)}>
          <form onSubmit={submitVoid} className="space-y-4">
            <p className="text-sm text-gray-600">The memo stays in the list but no longer counts. This can't be undone.</p>
            <Alert message={voidError} />
            <TextField label="Reason" autoFocus required maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setVoiding(null)}>Cancel</Button>
              <Button type="submit" variant="danger">Void memo</Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
