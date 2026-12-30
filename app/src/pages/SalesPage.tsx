import { useMemo, useState } from "react";
import { Ban, Download, Banknote, Undo2 } from "lucide-react";
import { api, type Sale, type User } from "@/api";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Badge, FormDialog, SearchBox, Section, Stat, Table } from "@/components/ui/kit";
import { MemoDialog } from "@/features/Memo";
import { DateRange, Page, PayDialog, useRange } from "@/features/shared";
import { PrintButton } from "@/features/Print";
import { useBusiness } from "@/lib/business";
import { downloadCsv } from "@/lib/csv";
import { errorMessage } from "@/lib/errors";
import { useLoad } from "@/lib/hooks";
import { latinDigits, toMinor } from "@/lib/money";

/** Memos and totals. Those who may view all choose the dates and search; others see their own day. */
export function SalesPage({ user }: { user: User }) {
  const { business, t, has, money, number, date } = useBusiness();
  const may = (p: User["permissions"][number]) => user.permissions.includes(p);
  const all = may("sales.view_all");
  const range = useRange();
  const [query, setQuery] = useState("");
  const [dueOnly, setDueOnly] = useState(false);
  const searching = all && (query.trim() !== "" || dueOnly);
  const { data, error, reload } = useLoad(async () => {
    const result = searching ? await api.searchSales(query.trim(), dueOnly) : await api.sales(all ? range.from : "", all ? range.to : "");
    return result.sales;
  }, [range.from, range.to, query, dueOnly]);
  const [open, setOpen] = useState<Sale | null>(null);
  const [action, setAction] = useState<"void" | "pay" | "return" | null>(null);
  const sales = data ?? [];
  const good = sales.filter((s) => !s.voidedAt);
  const sum = (amounts: number[]) => amounts.reduce((s, a) => s + toMinor(a, business.decimals), 0) / 10 ** business.decimals;
  const byMethod = useMemo(() => {
    const out = new Map<string, number[]>();
    for (const p of good.flatMap((s) => s.payments.filter((x) => x.kind !== "refund"))) out.set(p.method, [...(out.get(p.method) ?? []), p.amount]);
    return [...out];
  }, [good]);
  const done = async (next: Sale) => {
    setOpen(next);
    await reload();
  };
  const exportCsv = () =>
    downloadCsv(`sales-${range.from}-${range.to}.csv`, [
      ["Memo", "Date", "Cashier", "Customer", "Paid by", "Subtotal", "Discount", "Tax", "Total", "Paid", "Due", "Void reason"],
      ...sales.map((s) => [s.memoNo, s.date, s.cashier, s.customerName, s.method, s.subtotal, s.discount, s.tax, s.total, s.paid, s.due, s.voidReason]),
    ]);

  return (
    <Page error={error} loading={!data}>
      <div className="flex flex-wrap items-center gap-2">
        {all ? (
          <>
            <SearchBox value={query} onChange={setQuery} placeholder={t("Memo number, name or phone")} />
            <label className="flex items-center gap-2 text-sm text-gray-600">
              <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={dueOnly} onChange={(e) => setDueOnly(e.target.checked)} />
              {t("With dues")}
            </label>
            <Button variant="secondary" onClick={exportCsv} disabled={!sales.length}><Download className="h-4 w-4" /> {t("Export")}</Button>
            <PrintButton
              title={t("Sales")}
              subtitle={searching ? undefined : `${date(range.from)} — ${date(range.to)}`}
              disabled={!sales.length}
              sections={() => [{
                head: [t("Memo"), t("Date & time"), t("Customer"), t("Cashier"), t("Paid by"), t("Due"), t("Total")],
                figures: [5, 6],
                rows: [
                  ...sales.map((s) => [`#${s.memoNo}${s.voidedAt ? ` (${t("VOID")})` : ""}`, date(s.createdAt, true), s.customerName || s.customerPhone, s.cashier, s.method.split(" + ").map(t).join(" + "), s.due ? money(s.due) : "", money(s.voidedAt ? 0 : s.total)]),
                  [t("Total"), "", "", "", "", money(sum(good.map((s) => s.due))), money(sum(good.map((s) => s.total)))],
                ],
              }]}
            />
          </>
        ) : (
          <p className="text-sm text-gray-600">{t("Your memos of today.")}</p>
        )}
      </div>
      {all && !searching && <DateRange range={range} />}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <Stat label={t("Total sales")} value={money(sum(good.map((s) => s.total)))} />
        <Stat label={t("Memos")} value={number(good.length)} />
        {has("discounts") && <Stat label={t("Discounts")} value={money(sum(good.map((s) => s.discount)))} />}
        {has("tax") && <Stat label={business.taxName} value={money(sum(good.map((s) => s.tax)))} />}
        {has("customers") && <Stat label={t("Due")} value={money(sum(good.map((s) => s.due)))} />}
        {byMethod.map(([m, amounts]) => <Stat key={m} label={t(m)} value={money(sum(amounts))} />)}
      </div>

      <Section>
        <Table
          rows={sales}
          empty={t("No sales in this period.")}
          onRow={setOpen}
          columns={[
            { head: t("Memo"), cell: (s) => <b className="text-gray-900">#{s.memoNo}</b> },
            { head: t("Date & time"), cell: (s) => <span className="whitespace-nowrap">{date(s.createdAt, true)}</span> },
            { head: t("Customer"), cell: (s) => s.customerName || s.customerPhone || "—" },
            { head: t("Cashier"), cell: (s) => s.cashier },
            { head: t("Paid by"), cell: (s) => s.method.split(" + ").map(t).join(" + ") },
            {
              head: t("Status"),
              cell: (s) =>
                s.voidedAt ? <Badge tone="red">{t("VOID")}</Badge> : s.due > 0 ? <Badge tone="amber">{t("Due")} {money(s.due)}</Badge> : s.returns.length ? <Badge>{t("Returned")}</Badge> : <Badge tone="green">{t("Paid")}</Badge>,
            },
            { head: t("Total"), num: true, cell: (s) => <span className={s.voidedAt ? "text-gray-400 line-through" : "font-semibold text-gray-900"}>{money(s.total)}</span> },
          ]}
        />
      </Section>

      {open && !action && (
        <MemoDialog sale={open} onClose={() => setOpen(null)}>
          {!open.voidedAt && (
            <span className="mr-auto flex flex-wrap gap-2">
              {open.due > 0 && may("sales.create") && <Button variant="secondary" onClick={() => setAction("pay")}><Banknote className="h-4 w-4" /> {t("Collect due")}</Button>}
              {may("sales.refund") && open.items.some((i) => i.quantity > i.returned) && <Button variant="secondary" onClick={() => setAction("return")}><Undo2 className="h-4 w-4" /> {t("Return")}</Button>}
              {may("sales.void") && !open.returns.length && <Button variant="ghost" className="!text-[#dc2626]" onClick={() => setAction("void")}><Ban className="h-4 w-4" /> {t("Void")}</Button>}
            </span>
          )}
          {open.voidedAt && <p className="mr-auto self-center text-sm text-[#dc2626]">{t("Reason")}: {open.voidReason}</p>}
        </MemoDialog>
      )}
      {open && action === "void" && (
        <FormDialog title={`${t("Void memo")} #${open.memoNo}`} submit={t("Void memo")} fields={[{ name: "reason", label: t("Reason"), required: true, wide: true }]} onClose={() => setAction(null)} onSubmit={async (v) => done(await api.voidSale(open.id, v.reason))}>
          <p className="text-sm text-gray-600">{t("The memo stays on record but no longer counts. Money and stock are given back. This can't be undone.")}</p>
        </FormDialog>
      )}
      {open && action === "pay" && (
        <PayDialog title={`${t("Collect due")} — #${open.memoNo}`} due={open.due} onClose={() => setAction(null)} onPay={async (amount, methodId) => done(await api.payDue(open.id, { amount, methodId }))} />
      )}
      {open && action === "return" && <ReturnDialog sale={open} onClose={() => setAction(null)} onDone={done} />}
    </Page>
  );
}

function ReturnDialog({ sale, onClose, onDone }: { sale: Sale; onClose: () => void; onDone: (s: Sale) => Promise<void> }) {
  const { business, t, money, number } = useBusiness();
  const methods = business.paymentMethods.filter((m) => m.active);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [methodId, setMethodId] = useState(methods[0]?.id ?? "");
  const [reason, setReason] = useState("");
  const [restock, setRestock] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    const items = Object.entries(quantities).map(([itemId, q]) => ({ itemId, quantity: Number(latinDigits(q).replace(",", ".")) })).filter((i) => i.quantity > 0);
    if (!items.length) return setError(t("Choose what is returned"));
    if (!reason.trim()) return setError(t("Give a reason"));
    try {
      const next = await api.returnSale(sale.id, { items, methodId, reason, restock });
      onClose();
      await onDone(next);
    } catch (err) {
      setError(errorMessage(err));
    }
  };
  return (
    <Modal open title={`${t("Return")} — ${t("Memo")} #${sale.memoNo}`} onClose={onClose} footer={<div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>{t("Cancel")}</Button><Button onClick={() => void submit()}>{t("Return")}</Button></div>}>
      <div className="space-y-3">
        <Alert message={error} />
        {sale.items.filter((i) => i.quantity > i.returned).map((i) => (
          <label key={i.id} className="flex items-center gap-3 text-sm">
            <span className="min-w-0 flex-1">
              <span className="block font-medium text-gray-900">{i.name}</span>
              <span className="text-gray-500">{money(i.unitPrice)} · {t("up to")} {number(i.quantity - i.returned)}</span>
            </span>
            <input className="control !w-24 text-right" inputMode="decimal" placeholder="0" aria-label={`${t("Return")} ${i.name}`} value={quantities[i.id] ?? ""} onChange={(e) => setQuantities({ ...quantities, [i.id]: e.target.value })} />
          </label>
        ))}
        <select className="control" aria-label={t("Money goes back by")} value={methodId} onChange={(e) => setMethodId(e.target.value)}>
          {methods.map((m) => <option key={m.id} value={m.id}>{t("Money goes back by")}: {t(m.name)}</option>)}
        </select>
        <input className="control" placeholder={t("Reason")} aria-label={t("Reason")} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={restock} onChange={(e) => setRestock(e.target.checked)} />
          {t("Put the goods back in stock")}
        </label>
      </div>
    </Modal>
  );
}
