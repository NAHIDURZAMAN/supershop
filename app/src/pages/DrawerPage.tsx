import { useState } from "react";
import { Banknote, Unlock } from "lucide-react";
import { api } from "@/api";
import { Button } from "@/components/ui/Button";
import { Badge, FormDialog, Section, Table } from "@/components/ui/kit";
import { Page, useAmount } from "@/features/shared";
import { PrintButton } from "@/features/Print";
import { useBusiness } from "@/lib/business";
import { useLoad } from "@/lib/hooks";

/** A cashier's shift: the float at the start, what should be there, and what was counted. */
export function DrawerPage() {
  const { t, money, date } = useBusiness();
  const amount = useAmount();
  const { data, error, reload } = useLoad(() => api.shifts(), []);
  const [action, setAction] = useState<"open" | "close" | null>(null);
  const current = data?.current;
  const difference = (counted: number, expected: number) => {
    const d = Math.round((counted - expected) * 1000) / 1000;
    return d === 0 ? <Badge tone="green">{t("Matches")}</Badge> : <Badge tone={d < 0 ? "red" : "amber"}>{d > 0 ? "+" : ""}{money(d)}</Badge>;
  };
  return (
    <Page error={error} loading={!data}>
      <div className="card flex flex-wrap items-center gap-4 p-5">
        <span className="rounded-xl bg-brand-50 p-3 text-brand-600"><Banknote className="h-7 w-7" /></span>
        {current ? (
          <>
            <div className="mr-auto">
              <p className="text-sm text-gray-500">{t("Shift open since")} {date(current.openedAt, true)} · {t("Opening cash")} {money(current.openingCash)}</p>
              <p className="text-3xl font-bold tabular-nums text-gray-900">{money(current.expectedCash)}</p>
              <p className="text-xs text-gray-500">{t("Cash that should be in your drawer")}</p>
            </div>
            <Button onClick={() => setAction("close")}>{t("Count and close shift")}</Button>
          </>
        ) : (
          <>
            <div className="mr-auto">
              <p className="font-semibold text-gray-900">{t("No shift open")}</p>
              <p className="text-sm text-gray-500">{t("Open a shift with the cash already in the drawer, and count it when you finish.")}</p>
            </div>
            <Button onClick={() => setAction("open")}><Unlock className="h-4 w-4" /> {t("Open shift")}</Button>
          </>
        )}
      </div>
      <Section
        title={t("Past shifts")}
        actions={
          <PrintButton
            title={t("Cash drawer")}
            disabled={!data?.past.length}
            sections={() => [{
              head: [t("Cashier"), t("Opened"), t("Closed"), t("Expected"), t("Counted"), t("Difference"), t("Note")],
              figures: [3, 4, 5],
              rows: data!.past.map((s) => [s.userName, date(s.openedAt, true), s.closedAt ? date(s.closedAt, true) : "", money(s.expectedCash), money(s.countedCash ?? 0), money(Math.round(((s.countedCash ?? 0) - s.expectedCash) * 1000) / 1000), s.note]),
            }]}
          />
        }
      >
        <Table
          rows={data?.past ?? []}
          empty={t("Nothing yet.")}
          columns={[
            { head: t("Cashier"), cell: (s) => <b className="text-gray-900">{s.userName}</b> },
            { head: t("Opened"), cell: (s) => date(s.openedAt, true) },
            { head: t("Closed"), cell: (s) => (s.closedAt ? date(s.closedAt, true) : "—") },
            { head: t("Expected"), num: true, cell: (s) => money(s.expectedCash) },
            { head: t("Counted"), num: true, cell: (s) => money(s.countedCash ?? 0) },
            { head: t("Difference"), num: true, cell: (s) => difference(s.countedCash ?? 0, s.expectedCash) },
            { head: t("Note"), cell: (s) => s.note || "—" },
          ]}
        />
      </Section>
      {action && (
        <FormDialog
          title={action === "open" ? t("Open shift") : t("Count and close shift")}
          fields={[
            { name: "cash", label: action === "open" ? t("Opening cash") : t("Cash counted"), type: "number", required: true, wide: true },
            ...(action === "close" ? [{ name: "note", label: t("Note (optional)"), wide: true }] : []),
          ]}
          onClose={() => setAction(null)}
          onSubmit={async (v) => {
            await (action === "open" ? api.openShift(amount(v.cash)) : api.closeShift(amount(v.cash), v.note ?? ""));
            await reload();
          }}
        />
      )}
    </Page>
  );
}
