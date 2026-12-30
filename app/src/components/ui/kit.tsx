/** The building blocks every page is made of, so they all look and behave alike. */
import { useState, type FormEvent, type ReactNode } from "react";
import { Inbox, Search } from "lucide-react";
import { useBusiness } from "@/lib/business";
import { errorMessage } from "@/lib/errors";
import { Alert } from "./Alert";
import { Button } from "./Button";
import { SelectField, TextAreaField, TextField } from "./Field";
import { Modal } from "./Modal";

export function Toolbar({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2">{children}</div>;
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative mr-auto w-full sm:w-72">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
      <input type="search" className="control !pl-9" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string }[]; value: T; onChange: (id: T) => void }) {
  return (
    <div role="tablist" className="inline-flex flex-wrap gap-1 rounded-xl bg-gray-100 p-1">
      {tabs.map((t) => (
        <button key={t.id} type="button" role="tab" aria-selected={t.id === value} onClick={() => onChange(t.id)} className={`rounded-lg px-3 py-1.5 text-sm font-medium ${t.id === value ? "bg-surface text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-800"}`}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

const TONES = { gray: "bg-gray-100 text-gray-600", green: "bg-[#16a34a]/10 text-[#16a34a]", red: "bg-[#dc2626]/10 text-[#dc2626]", amber: "bg-[#d97706]/15 text-[#b45309] dark:text-[#fbbf24]", brand: "bg-brand-50 text-brand-700" };
export const Badge = ({ tone = "gray", children }: { tone?: keyof typeof TONES; children: ReactNode }) => (
  <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${TONES[tone]}`}>{children}</span>
);

export function Stat({ label, value, hint, icon }: { label: string; value: ReactNode; hint?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="card flex items-start gap-3 p-4">
      {icon && <span className="rounded-lg bg-brand-50 p-2 text-brand-600">{icon}</span>}
      <div className="min-w-0">
        <p className="truncate text-xs font-medium text-gray-500">{label}</p>
        <p className="mt-0.5 text-xl font-semibold tabular-nums text-gray-900">{value}</p>
        {hint && <p className="mt-0.5 text-xs text-gray-500">{hint}</p>}
      </div>
    </div>
  );
}

export function Section({ title, actions, children, className = "" }: { title?: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card overflow-hidden ${className}`}>
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 px-4 py-3">
          <h2 className="text-sm font-semibold text-gray-900">{title}</h2>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export interface Column<T> {
  head: string;
  cell: (row: T) => ReactNode;
  /** Right-aligned, for figures. */
  num?: boolean;
}

export function Table<T>({ columns, rows, empty, onRow }: { columns: Column<T>[]; rows: T[]; empty: string; onRow?: (row: T) => void }) {
  if (!rows.length) {
    return (
      <div className="flex flex-col items-center gap-2 px-4 py-12 text-sm text-gray-500">
        <Inbox className="h-8 w-8 text-gray-300" />
        {empty}
      </div>
    );
  }
  return (
    <div className="thin-scroll overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-gray-200 bg-gray-50 text-xs font-medium uppercase tracking-wide text-gray-500">
          <tr>
            {columns.map((c, i) => (
              <th key={i} className={`whitespace-nowrap px-4 py-2.5 ${c.num ? "text-right" : ""}`}>{c.head}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {rows.map((row, r) => (
            <tr key={r} onClick={onRow && (() => onRow(row))} className={onRow ? "cursor-pointer hover:bg-gray-50" : ""}>
              {columns.map((c, i) => (
                <td key={i} className={`px-4 py-2.5 ${c.num ? "whitespace-nowrap text-right tabular-nums" : ""}`}>{c.cell(row)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export interface FormField {
  name: string;
  label: string;
  type?: "text" | "number" | "date" | "password" | "textarea" | "select" | "tel" | "email";
  options?: { value: string; label: string }[];
  required?: boolean;
  /** Takes the whole row. */
  wide?: boolean;
}

/** A dialog with a few fields. `onSubmit` throws to keep it open with the message. */
export function FormDialog({ title, fields, initial = {}, submit, onSubmit, onClose, children }: {
  title: string; fields: FormField[]; initial?: Record<string, string>; submit?: string;
  onSubmit: (values: Record<string, string>) => Promise<unknown>; onClose: () => void; children?: ReactNode;
}) {
  const { t } = useBusiness();
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(fields.map((f) => [f.name, initial[f.name] ?? f.options?.[0]?.value ?? ""])));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const send = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSubmit(values);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };
  return (
    <Modal open title={title} onClose={onClose}>
      <form onSubmit={send} className="space-y-4">
        <Alert message={error} />
        {children}
        <div className="grid gap-3 sm:grid-cols-2">
          {fields.map((f, i) => {
            const props = { label: f.label, value: values[f.name], required: f.required, autoFocus: i === 0, onChange: (e: { target: { value: string } }) => setValues((v) => ({ ...v, [f.name]: e.target.value })) };
            return (
              <div key={f.name} className={f.wide ? "sm:col-span-2" : ""}>
                {f.type === "select" ? (
                  <SelectField {...props}>{f.options!.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</SelectField>
                ) : f.type === "textarea" ? (
                  <TextAreaField {...props} />
                ) : (
                  <TextField {...props} type={f.type === "number" ? "text" : (f.type ?? "text")} inputMode={f.type === "number" ? "decimal" : undefined} />
                )}
              </div>
            );
          })}
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>{t("Cancel")}</Button>
          <Button type="submit" disabled={busy}>{submit ?? t("Save")}</Button>
        </div>
      </form>
    </Modal>
  );
}
