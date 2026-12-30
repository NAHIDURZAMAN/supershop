import { useState } from "react";
import { Download, Plus, Trash2 } from "lucide-react";
import { api, type Expense } from "@/api";
import { Button } from "@/components/ui/Button";
import { confirmDialog } from "@/components/ui/ConfirmDialog";
import { Badge, FormDialog, Section, Stat, Table, Toolbar } from "@/components/ui/kit";
import { DateRange, Page, useAmount, useRange } from "@/features/shared";
import { PrintButton } from "@/features/Print";
import { useBusiness } from "@/lib/business";
import { downloadCsv } from "@/lib/csv";
import { useLoad } from "@/lib/hooks";

export function ExpensesPage() {
  const { business, t, money, number, date } = useBusiness();
  const amount = useAmount();
  const range = useRange();
  const { data, error, reload } = useLoad(() => api.expenses(range.from, range.to), [range.from, range.to]);
  const [adding, setAdding] = useState(false);
  const list = data?.expenses ?? [];
  const good = list.filter((e) => !e.voided);
  const remove = async (e: Expense) => {
    if (!(await confirmDialog({ title: t("Delete"), confirmLabel: t("Delete"), cancelLabel: t("Cancel"), message: `${e.category}: ${money(e.amount)}. ${t("It stays on record, struck through.")}` }))) return;
    await api.voidExpense(e.id);
    await reload();
  };
  return (
    <Page error={error} loading={!data}>
      <Toolbar>
        <DateRange range={range} />
        <span className="ml-auto" />
        <Button variant="secondary" disabled={!good.length} onClick={() => downloadCsv("expenses.csv", [["Date", "Category", "Note", "Method", "Amount", "By"], ...good.map((e) => [e.date, e.category, e.note, e.method, e.amount, e.userName])])}>
          <Download className="h-4 w-4" /> {t("Export")}
        </Button>
        <PrintButton
          title={t("Expenses")}
          subtitle={`${date(range.from)} — ${date(range.to)}`}
          disabled={!good.length}
          sections={() => [{
            head: [t("Date"), t("What for"), t("Note"), t("Payment method"), t("By"), t("Amount")],
            figures: [5],
            rows: [...good.map((e) => [date(e.date), e.category, e.note, t(e.method), e.userName, money(e.amount)]), [t("Total"), "", "", "", "", money(good.reduce((s, e) => s + e.amount, 0))]],
          }]}
        />
        <Button onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> {t("Add expense")}</Button>
      </Toolbar>
      <div className="grid gap-3 sm:grid-cols-2">
        <Stat label={t("Spent in this period")} value={money(good.reduce((s, e) => s + e.amount, 0))} />
        <Stat label={t("Entries")} value={number(good.length)} />
      </div>
      <Section>
        <Table
          rows={list}
          empty={t("No expenses in this period.")}
          columns={[
            { head: t("Date"), cell: (e) => date(e.date) },
            { head: t("What for"), cell: (e) => <b className={e.voided ? "text-gray-400 line-through" : "text-gray-900"}>{e.category}</b> },
            { head: t("Note"), cell: (e) => e.note || "—" },
            { head: t("Payment method"), cell: (e) => <Badge>{t(e.method)}</Badge> },
            { head: t("By"), cell: (e) => e.userName },
            { head: t("Amount"), num: true, cell: (e) => <span className={e.voided ? "text-gray-400 line-through" : "font-semibold"}>{money(e.amount)}</span> },
            { head: "", num: true, cell: (e) => !e.voided && <Button variant="ghost" className="!px-2 !py-1" aria-label={t("Delete")} onClick={() => void remove(e)}><Trash2 className="h-4 w-4" /></Button> },
          ]}
        />
      </Section>
      {adding && (
        <FormDialog
          title={t("Add expense")}
          fields={[
            { name: "category", label: t("What for (rent, electricity…)"), required: true },
            { name: "amount", label: `${t("Amount")} (${business.currencySymbol})`, type: "number", required: true },
            { name: "methodId", label: t("Payment method"), type: "select", options: business.paymentMethods.filter((m) => m.active).map((m) => ({ value: m.id, label: t(m.name) })) },
            { name: "date", label: t("Date"), type: "date" },
            { name: "note", label: t("Note (optional)"), wide: true },
          ]}
          initial={{ date: range.today }}
          onClose={() => setAdding(false)}
          onSubmit={async (v) => {
            await api.addExpense({ category: v.category, amount: amount(v.amount), methodId: v.methodId, note: v.note, date: v.date || undefined });
            await reload();
          }}
        >
          {!!data?.categories.length && <p className="text-xs text-gray-500">{t("Used before")}: {data.categories.join(", ")}</p>}
        </FormDialog>
      )}
    </Page>
  );
}
