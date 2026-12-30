import { useState } from "react";
import { createPortal } from "react-dom";
import type { ReactNode } from "react";
import { FormDialog, type FormField } from "@/components/ui/kit";
import { Spinner } from "@/components/ui/Spinner";
import { Alert } from "@/components/ui/Alert";
import { useBusiness } from "@/lib/business";
import { parseAmount } from "@/lib/money";

/** A page's frame: consistent margins, and the spinner or error while it loads. */
export function Page({ children, error, loading }: { children: ReactNode; error?: string | null; loading?: boolean }) {
  return (
    <div className="mx-auto w-full max-w-[1500px] space-y-4 p-3 sm:p-5">
      <Alert message={error ?? null} />
      {loading && !error ? <div className="flex justify-center py-16"><Spinner /></div> : children}
    </div>
  );
}

/** A copy outside the app, which is the only thing that gets printed. */
export const Printout = ({ children }: { children: ReactNode }) => createPortal(<div className="print-only">{children}</div>, document.body);

const shift = (date: string, days: number) => new Date(new Date(`${date}T12:00:00Z`).getTime() + days * 86_400_000).toISOString().slice(0, 10);

export function useRange() {
  const { business } = useBusiness();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: business.timeZone }).format(new Date());
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  return { from, to, today, set: (a: string, b: string) => { setFrom(a); setTo(b); } };
}

export function DateRange({ range }: { range: ReturnType<typeof useRange> }) {
  const { t } = useBusiness();
  const { from, to, today, set } = range;
  const presets: [string, string, string][] = [
    [t("Today"), today, today],
    [t("Yesterday"), shift(today, -1), shift(today, -1)],
    [t("7 days"), shift(today, -6), today],
    [t("30 days"), shift(today, -29), today],
    [t("This month"), `${today.slice(0, 8)}01`, today],
  ];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex flex-wrap gap-1">
        {presets.map(([label, a, b]) => (
          <button key={label} type="button" onClick={() => set(a, b)} aria-pressed={from === a && to === b} className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium ${from === a && to === b ? "border-brand-600 bg-brand-50 text-brand-700" : "border-gray-300 bg-surface text-gray-600 hover:bg-gray-50"}`}>
            {label}
          </button>
        ))}
      </div>
      <input type="date" aria-label={t("From")} className="control !w-auto !py-1.5" value={from} max={to} onChange={(e) => e.target.value && set(e.target.value, to)} />
      <input type="date" aria-label={t("To")} className="control !w-auto !py-1.5" value={to} min={from} onChange={(e) => e.target.value && set(from, e.target.value)} />
    </div>
  );
}

/** Turns a typed amount into a number, or says what is wrong. */
export function useAmount() {
  const { business, t } = useBusiness();
  return (text: string) => {
    const n = parseAmount(text ?? "", business.numberLocale);
    if (n === null) throw new Error(t("Enter amounts as numbers."));
    return n;
  };
}

/** Money in or out: how much and by which method. */
export function PayDialog({ title, due, onPay, onClose }: { title: string; due: number; onPay: (amount: number, methodId: string) => Promise<unknown>; onClose: () => void }) {
  const { business, t, money } = useBusiness();
  const amount = useAmount();
  const fields: FormField[] = [
    { name: "amount", label: `${t("Amount")} (${business.currencySymbol})`, type: "number", required: true },
    { name: "methodId", label: t("Payment method"), type: "select", options: business.paymentMethods.filter((m) => m.active).map((m) => ({ value: m.id, label: t(m.name) })) },
  ];
  return (
    <FormDialog title={title} fields={fields} initial={{ amount: String(due) }} onClose={onClose} onSubmit={(v) => onPay(amount(v.amount), v.methodId)}>
      <p className="text-sm text-gray-600">{t("Due")}: <b className="text-gray-900">{money(due)}</b></p>
    </FormDialog>
  );
}
