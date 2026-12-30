import { Link } from "react-router-dom";
import { AlertTriangle, Banknote, Contact, Package, Receipt, TrendingUp, Wallet, Boxes } from "lucide-react";
import { api } from "@/api";
import { Badge, Section, Stat } from "@/components/ui/kit";
import { Page } from "@/features/shared";
import { useBusiness } from "@/lib/business";
import { useLoad } from "@/lib/hooks";

/** Rows with a bar showing each one's share of the largest. */
function Bars({ rows, format, empty }: { rows: { name: string; value: number; note?: string }[]; format: (n: number) => string; empty: string }) {
  const max = Math.max(...rows.map((r) => r.value), 0);
  if (!rows.length) return <p className="px-4 py-10 text-center text-sm text-gray-500">{empty}</p>;
  return (
    <ul className="space-y-3 p-4">
      {rows.map((r) => (
        <li key={r.name}>
          <div className="flex justify-between gap-3 text-sm">
            <span className="min-w-0 truncate text-gray-700">{r.name}{r.note && <span className="text-gray-400"> {r.note}</span>}</span>
            <span className="font-medium tabular-nums text-gray-900">{format(r.value)}</span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-gray-100">
            <div className="h-full rounded-full bg-brand-500" style={{ width: `${max > 0 ? Math.max((r.value / max) * 100, 0) : 0}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function DashboardPage() {
  const { t, has, money, number, date } = useBusiness();
  const { data, error } = useLoad(() => api.dashboard(), []);
  if (!data) return <Page error={error} loading><></></Page>;
  const top = Math.max(...data.trend.map((d) => d.sales), 0);
  return (
    <Page error={error}>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat icon={<Banknote className="h-5 w-5" />} label={t("Today's sales")} value={money(data.today.sales)} hint={`${number(data.today.memos)} ${t("Memos")}`} />
        <Stat icon={<TrendingUp className="h-5 w-5" />} label={t("Last 7 days")} value={money(data.week)} />
        <Stat icon={<Receipt className="h-5 w-5" />} label={t("Last 30 days")} value={money(data.month.sales)} hint={`${number(data.month.memos)} ${t("Memos")}`} />
        <Stat icon={<Wallet className="h-5 w-5" />} label={t("Net profit, 30 days")} value={money(data.month.netProfit)} hint={data.month.linesWithoutCost ? t("Some products have no cost price") : `${t("Expenses")} ${money(data.month.expenses)}`} />
        {has("customers") && <Stat icon={<Contact className="h-5 w-5" />} label={t("Owed by customers")} value={money(data.due)} hint={`${number(data.customers)} ${t("Customers")}`} />}
        <Stat icon={<Package className="h-5 w-5" />} label={t("Products")} value={number(data.products)} />
        {has("inventory") && <Stat icon={<Boxes className="h-5 w-5" />} label={t("Stock value at cost")} value={money(data.stockValue)} />}
        {has("inventory") && <Stat icon={<AlertTriangle className="h-5 w-5" />} label={t("Low stock")} value={number(data.lowStock.length)} />}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Section title={t("Sales, last 14 days")} className="lg:col-span-2">
          <div className="flex h-56 items-end gap-1.5 px-4 pt-6">
            {data.trend.map((d) => (
              <div key={d.date} className="group relative flex h-full flex-1 items-end" title={`${date(d.date)}: ${money(d.sales)}`}>
                <div className="w-full rounded-t bg-brand-500 group-hover:bg-brand-700" style={{ height: top ? `${Math.max((d.sales / top) * 100, d.sales ? 2 : 0)}%` : 0 }} />
                <span className="pointer-events-none absolute -top-5 left-1/2 hidden -translate-x-1/2 whitespace-nowrap text-xs font-medium text-gray-900 group-hover:block">{money(d.sales)}</span>
              </div>
            ))}
          </div>
          <div className="flex gap-1.5 border-t border-gray-200 px-4 py-2 text-center text-[11px] text-gray-500">
            {data.trend.map((d) => <span key={d.date} className="flex-1">{Number(d.date.slice(8))}</span>)}
          </div>
        </Section>
        <Section title={t("Money in by method, 30 days")}>
          <Bars rows={data.methods.map((m) => ({ name: t(m.name), value: m.amount }))} format={money} empty={t("Nothing yet.")} />
        </Section>
        <Section title={t("Best sellers, 30 days")}>
          <Bars rows={data.top.map((p) => ({ name: p.name, value: p.sales, note: `× ${number(p.quantity)}` }))} format={money} empty={t("Nothing yet.")} />
        </Section>
        {has("inventory") && (
          <Section title={t("Low stock")} actions={<Link className="text-xs font-medium text-brand-600" to="/inventory">{t("View")}</Link>}>
            <ul className="divide-y divide-gray-100 text-sm">
              {data.lowStock.map((p) => (
                <li key={p.name} className="flex justify-between gap-3 px-4 py-2.5">{p.name}<Badge tone={p.stock <= 0 ? "red" : "amber"}>{number(p.stock)}</Badge></li>
              ))}
              {!data.lowStock.length && <li className="px-4 py-10 text-center text-gray-500">{t("Stock is fine.")}</li>}
            </ul>
          </Section>
        )}
        {has("batches") && (
          <Section title={t("Expiring within 30 days")}>
            <ul className="divide-y divide-gray-100 text-sm">
              {data.expiring.map((b, i) => (
                <li key={i} className="flex justify-between gap-3 px-4 py-2.5">{b.name} {b.batchNo && `(${b.batchNo})`} × {number(b.quantity)}<Badge tone="red">{date(b.expiry)}</Badge></li>
              ))}
              {!data.expiring.length && <li className="px-4 py-10 text-center text-gray-500">{t("Nothing yet.")}</li>}
            </ul>
          </Section>
        )}
        <Section title={t("Not sold in 30 days")}>
          <ul className="divide-y divide-gray-100 text-sm">
            {data.slow.map((name) => <li key={name} className="truncate px-4 py-2.5">{name}</li>)}
            {!data.slow.length && <li className="px-4 py-10 text-center text-gray-500">{t("Nothing yet.")}</li>}
          </ul>
        </Section>
      </div>
    </Page>
  );
}
