import { useState } from "react";
import { Play, Printer, Trash2 } from "lucide-react";
import { api, type Held, type User } from "@/api";
import { Button } from "@/components/ui/Button";
import { confirmDialog } from "@/components/ui/ConfirmDialog";
import { Badge, Section, Table, Tabs } from "@/components/ui/kit";
import { DocDialog } from "@/features/Memo";
import { Page } from "@/features/shared";
import { useBusiness } from "@/lib/business";
import { useLoad } from "@/lib/hooks";
import { lineMinor, totals } from "@/lib/money";

/** Memos put aside, and quotations given to customers. */
export function HeldPage({ onResume }: { user: User; onResume: (held: Held) => void }) {
  const { business, t, has, money, date } = useBusiness();
  const { data, error, reload } = useLoad(() => api.held(), []);
  const [kind, setKind] = useState<"hold" | "quote">("hold");
  const [printing, setPrinting] = useState<Held | null>(null);
  const rows = (data ?? []).filter((h) => h.kind === kind);
  const remove = async (h: Held) => {
    if (!(await confirmDialog({ title: t("Delete"), confirmLabel: t("Delete"), cancelLabel: t("Cancel"), message: `${h.label || money(h.total)}: ${t("Delete it?")}` }))) return;
    await api.removeHeld(h.id);
    await reload();
  };
  const doc = (h: Held) => {
    const taxRate = has("tax") ? business.taxRate : 0;
    const bill = totals({ lines: h.cart.items, discount: h.cart.discount, taxRate, taxInclusive: business.taxInclusive, decimals: business.decimals });
    return {
      title: t("Quotation"),
      number: t("Quotation"),
      when: date(h.createdAt, true),
      meta: (h.customerName ? [[t("Customer"), h.customerName]] : []) as [string, string][],
      items: h.cart.items.map((i) => ({ ...i, subtotal: lineMinor(i, business.decimals) / 10 ** business.decimals })),
      totals: [
        ...(h.cart.discount ? [[t("Discount"), money(-h.cart.discount)] as [string, string]] : []),
        ...(taxRate ? [[`${business.taxInclusive ? `${t("Includes")} ` : ""}${business.taxName} ${taxRate}%`, money(bill.tax)] as [string, string]] : []),
        [t("TOTAL"), money(bill.total), true] as [string, string, boolean],
      ],
    };
  };
  return (
    <Page error={error} loading={!data}>
      <Tabs value={kind} onChange={setKind} tabs={[{ id: "hold", label: t("Held memos") }, { id: "quote", label: t("Quotations") }]} />
      <Section>
        <Table
          rows={rows}
          empty={t("Nothing here. Use Hold or Quotation at the counter.")}
          columns={[
            { head: t("Saved"), cell: (h) => date(h.createdAt, true) },
            { head: t("Note"), cell: (h) => h.label || "—" },
            { head: t("Customer"), cell: (h) => h.customerName || "—" },
            { head: t("Items"), cell: (h) => <span className="line-clamp-1 max-w-xs">{h.cart.items.map((i) => i.name).join(", ")}</span> },
            { head: t("By"), cell: (h) => <Badge>{h.userName}</Badge> },
            { head: t("Total"), num: true, cell: (h) => <b>{money(h.total)}</b> },
            {
              head: "",
              num: true,
              cell: (h) => (
                <span className="inline-flex gap-1">
                  <Button className="!py-1" onClick={() => onResume(h)}><Play className="h-3.5 w-3.5" /> {t("Sell")}</Button>
                  {h.kind === "quote" && <Button variant="ghost" className="!px-2 !py-1" aria-label={t("Print / PDF")} onClick={() => setPrinting(h)}><Printer className="h-4 w-4" /></Button>}
                  <Button variant="ghost" className="!px-2 !py-1" aria-label={t("Delete")} onClick={() => void remove(h)}><Trash2 className="h-4 w-4" /></Button>
                </span>
              ),
            },
          ]}
        />
      </Section>
      {printing && <DocDialog doc={doc(printing)} title={t("Quotation")} onClose={() => setPrinting(null)} />}
    </Page>
  );
}
