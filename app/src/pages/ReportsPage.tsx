import { useState } from "react";
import { Download } from "lucide-react";
import { api, type Report } from "@/api";
import { Button } from "@/components/ui/Button";
import { Section, Stat, Table, Tabs, Toolbar, type Column } from "@/components/ui/kit";
import { DateRange, Page, useRange } from "@/features/shared";
import { PrintButton } from "@/features/Print";
import { useBusiness } from "@/lib/business";
import { downloadCsv } from "@/lib/csv";
import { useLoad } from "@/lib/hooks";

type TabId = "byDay" | "products" | "byCategory" | "byMethod" | "byCashier" | "expenses";
type Row = Record<string, string | number>;

export function ReportsPage() {
  const { business, t, has, money, number, date } = useBusiness();
  const range = useRange();
  const { data, error } = useLoad(() => api.report(range.from, range.to), [range.from, range.to]);
  const [tab, setTab] = useState<TabId>("byDay");

  const tabs: { id: TabId; label: string; keys: [string, string, "money" | "number" | "text" | "date"][] }[] = [
    { id: "byDay", label: t("By day"), keys: [["name", t("Date"), "date"], ["memos", t("Memos"), "number"], ["sales", t("Sales"), "money"]] },
    { id: "products", label: t("By product"), keys: [["name", t("Product"), "text"], ["quantity", t("Qty"), "number"], ["cost", t("Cost"), "money"], ["sales", t("Sales"), "money"]] },
    { id: "byCategory", label: t("By category"), keys: [["name", t("Category"), "text"], ["quantity", t("Qty"), "number"], ["sales", t("Sales"), "money"]] },
    { id: "byMethod", label: t("Money in"), keys: [["name", t("Payment method"), "text"], ["amount", t("Amount"), "money"]] },
    { id: "byCashier", label: t("By cashier"), keys: [["name", t("Cashier"), "text"], ["memos", t("Memos"), "number"], ["sales", t("Sales"), "money"]] },
    ...(has("expenses") ? [{ id: "expenses" as TabId, label: t("Expenses"), keys: [["name", t("What for"), "text"], ["amount", t("Amount"), "money"]] as [string, string, "money" | "text"][] }] : []),
  ];
  const active = tabs.find((x) => x.id === tab)!;
  const rows = ((data?.[tab] ?? []) as unknown) as Row[];
  const show = (value: string | number, kind: string) => (kind === "money" ? money(Number(value)) : kind === "number" ? number(Number(value)) : kind === "date" ? date(String(value)) : t(String(value)));
  const columns: Column<Row>[] = active.keys.map(([key, head, kind]) => ({ head, num: kind === "money" || kind === "number", cell: (r) => show(r[key], kind) }));
  const summary = (s: Report["summary"]): [string, number, boolean?][] => [
    [t("Total sales"), s.sales],
    [t("Returns"), -s.returns],
    ...(has("tax") ? [[business.taxName, -s.tax] as [string, number]] : []),
    [t("Cost of goods sold"), -s.cost],
    [t("Gross profit"), s.grossProfit, true],
    ...(has("expenses") ? [[t("Expenses"), -s.expenses] as [string, number]] : []),
    [t("Net profit"), s.netProfit, true],
  ];

  const table = <Table rows={rows} empty={t("Nothing yet.")} columns={columns} />;
  return (
    <Page error={error} loading={!data}>
      <Toolbar>
        <DateRange range={range} />
        <span className="ml-auto" />
        <Button variant="secondary" onClick={() => downloadCsv(`${tab}-${range.from}-${range.to}.csv`, [active.keys.map((k) => k[1]), ...rows.map((r) => active.keys.map((k) => r[k[0]]))])}><Download className="h-4 w-4" /> {t("Export for Excel")}</Button>
        <PrintButton
          title={t("Reports")}
          subtitle={`${date(range.from)} — ${date(range.to)}`}
          disabled={!data}
          sections={() => [
            { heading: t("Profit"), head: ["", ""], figures: [1], rows: [[t("Memos"), number(data!.summary.memos)], [t("Discounts"), money(data!.summary.discount)], ...summary(data!.summary).map(([label, value]) => [label, money(value)])] },
            ...tabs.map((x) => ({
              heading: x.label,
              head: x.keys.map((k) => k[1]),
              figures: x.keys.flatMap((k, i) => (k[2] === "money" || k[2] === "number" ? [i] : [])),
              rows: ((data![x.id] ?? []) as unknown as Row[]).map((r) => x.keys.map(([k, , kind]) => show(r[k], kind))),
            })),
          ]}
        />
      </Toolbar>
      {data && (
        <>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
            <div className="grid content-start gap-3 sm:grid-cols-3">
              <Stat label={t("Total sales")} value={money(data.summary.sales)} />
              <Stat label={t("Memos")} value={number(data.summary.memos)} />
              <Stat label={t("Discounts")} value={money(data.summary.discount)} />
              <Stat label={t("Returns")} value={money(data.summary.returns)} />
              <Stat label={t("Still due from these sales")} value={money(data.summary.newDue)} />
              {has("tax") && <Stat label={business.taxName} value={money(data.summary.tax)} />}
            </div>
            <Section title={t("Profit")}>
              <dl className="divide-y divide-gray-100 text-sm">
                {summary(data.summary).map(([label, value, strong]) => (
                  <div key={label} className={`flex justify-between px-4 py-2 ${strong ? "bg-gray-50 font-semibold text-gray-900" : "text-gray-600"}`}><dt>{label}</dt><dd className="tabular-nums">{money(value)}</dd></div>
                ))}
              </dl>
              {data.summary.linesWithoutCost > 0 && <p className="border-t border-gray-200 px-4 py-2 text-xs text-[#b45309] dark:text-[#fbbf24]">{t("Some products have no cost price, so profit looks higher than it is.")}</p>}
            </Section>
          </div>
          <Tabs value={tab} onChange={setTab} tabs={tabs.map(({ id, label }) => ({ id, label }))} />
          <Section>{table}</Section>
        </>
      )}
    </Page>
  );
}
