import { useState } from "react";
import { Download, SlidersHorizontal } from "lucide-react";
import { api, chosenBranch, type Product } from "@/api";
import { Button } from "@/components/ui/Button";
import { Badge, FormDialog, SearchBox, Section, Stat, Table, Tabs, Toolbar } from "@/components/ui/kit";
import { fullName, matchesSearch } from "@/features/calc";
import { Page, useAmount } from "@/features/shared";
import { PrintButton } from "@/features/Print";
import { useBusiness } from "@/lib/business";
import { downloadCsv } from "@/lib/csv";
import { useLoad } from "@/lib/hooks";

export function InventoryPage() {
  const { business, t, money, number, date, has } = useBusiness();
  const batches = useLoad(() => api.batches(), []);
  const [moving, setMoving] = useState<Product | null>(null);
  const here = chosenBranch();
  const branches = business.branches.filter((b) => b.active);
  const current = branches.find((b) => b.id === here)?.id ?? branches[0]?.id;
  const amount = useAmount();
  const [tab, setTab] = useState<"stock" | "low" | "moves" | "lots">("stock");
  const products = useLoad(() => api.products(true), []);
  const moves = useLoad(() => api.movements(), []);
  const [query, setQuery] = useState("");
  const [adjusting, setAdjusting] = useState<Product | null>(null);
  const all = products.data ?? [];
  // A product with variants holds no stock of its own.
  const items = all.filter((p) => !all.some((v) => v.parentId === p.id)).map((p) => ({ ...p, full: fullName(p, all) }));
  const tracked = items.filter((p) => p.trackStock);
  const low = tracked.filter((p) => p.stock <= p.minStock);
  const rows = (tab === "low" ? low : items).filter((p) => matchesSearch({ ...p, name: p.full }, query));
  const value = tracked.reduce((s, p) => s + Math.max(p.stock, 0) * p.costPrice, 0);

  return (
    <Page error={products.error ?? moves.error} loading={!products.data}>
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label={t("Products counted")} value={number(tracked.length)} />
        <Stat label={t("Stock value at cost")} value={money(value)} />
        <Stat label={t("Low stock")} value={number(low.length)} />
        <Stat label={t("Out of stock")} value={number(tracked.filter((p) => p.stock <= 0).length)} />
      </div>
      <Toolbar>
        <Tabs value={tab} onChange={setTab} tabs={[{ id: "stock", label: t("All stock") }, { id: "low", label: t("Low stock") }, { id: "moves", label: t("Stock history") }, ...(has("batches") ? [{ id: "lots" as const, label: t("Batches & expiry") }] : [])]} />
        <span className="ml-auto" />
        {(tab === "stock" || tab === "low") && <SearchBox value={query} onChange={setQuery} placeholder={t("Name, SKU or barcode")} />}
        <Button variant="secondary" onClick={() => downloadCsv("stock.csv", [["Product", "Stock", "Minimum", "Cost", "Value"], ...tracked.map((p) => [p.full, p.stock, p.minStock, p.costPrice, p.stock * p.costPrice])])}>
          <Download className="h-4 w-4" /> {t("Export")}
        </Button>
        <PrintButton
          title={t("Stock")}
          sections={() => [{
            head: [t("Product"), t("In stock"), t("Minimum"), t("Cost"), t("Value")],
            figures: [1, 2, 3, 4],
            rows: [...tracked.map((p) => [p.full, number(p.stock), number(p.minStock), money(p.costPrice), money(Math.round(Math.max(p.stock, 0) * p.costPrice * 100) / 100)]), [t("Total"), "", "", "", money(Math.round(value * 100) / 100)]],
          }]}
        />
      </Toolbar>
      <Section>
        {tab === "lots" ? (
          <Table
            rows={batches.data ?? []}
            empty={t("Nothing yet.")}
            columns={[
              { head: t("Product"), cell: (b) => <b className="text-gray-900">{b.product}</b> },
              { head: t("Batch number"), cell: (b) => b.batchNo || "—" },
              { head: t("Expiry date"), cell: (b) => (b.expiry ? <Badge tone={b.expiry < new Date().toISOString().slice(0, 10) ? "red" : "gray"}>{date(b.expiry)}</Badge> : "—") },
              { head: t("Qty"), num: true, cell: (b) => number(b.quantity) },
            ]}
          />
        ) : tab === "moves" ? (
          <Table
            rows={moves.data ?? []}
            empty={t("Nothing yet.")}
            columns={[
              { head: t("Date & time"), cell: (m) => date(m.createdAt, true) },
              { head: t("Product"), cell: (m) => <b className="text-gray-900">{m.product}</b> },
              { head: t("Why"), cell: (m) => <Badge>{t(m.type)}</Badge> },
              { head: t("Note"), cell: (m) => m.note || "—" },
              { head: t("By"), cell: (m) => m.userName },
              { head: t("Qty"), num: true, cell: (m) => <b className={m.quantity > 0 ? "text-[#16a34a]" : "text-[#dc2626]"}>{m.quantity > 0 ? "+" : ""}{number(m.quantity)}</b> },
            ]}
          />
        ) : (
          <Table
            rows={rows}
            empty={t("No products match.")}
            columns={[
              { head: t("Product"), cell: (p) => <b className="text-gray-900">{p.full}</b> },
              { head: t("In stock"), num: true, cell: (p) => (p.trackStock ? <Badge tone={p.stock <= 0 ? "red" : p.stock <= p.minStock ? "amber" : "green"}>{number(p.stock)} {p.unit && t(p.unit)}</Badge> : <span className="text-xs text-gray-400">{t("not counted")}</span>) },
              { head: t("Minimum"), num: true, cell: (p) => number(p.minStock) },
              { head: t("Cost"), num: true, cell: (p) => (p.costPrice ? money(p.costPrice) : "—") },
              { head: t("Value"), num: true, cell: (p) => (p.trackStock ? money(Math.round(Math.max(p.stock, 0) * p.costPrice * 100) / 100) : "—") },
              { head: "", num: true, cell: (p) => (
                <span className="inline-flex gap-1">
                  {!p.bundle && <Button variant="secondary" className="!py-1" onClick={() => setAdjusting(p)}><SlidersHorizontal className="h-3.5 w-3.5" /> {t("Adjust")}</Button>}
                  {has("branches") && branches.length > 1 && p.trackStock && here !== "all" && <Button variant="secondary" className="!py-1" onClick={() => setMoving(p)}>{t("Transfer")}</Button>}
                </span>
              ) },
            ]}
          />
        )}
      </Section>
      {adjusting && (
        <FormDialog
          title={fullName(adjusting, all)}
          fields={[
            { name: "action", label: t("What happened"), type: "select", options: [{ value: "add", label: t("Stock came in") }, { value: "remove", label: t("Stock went out") }, { value: "count", label: t("Counted on the shelf") }, { value: "damaged", label: t("Damaged") }, { value: "expired", label: t("Expired") }] },
            { name: "quantity", label: t("Quantity"), type: "number", required: true },
            ...(adjusting.batchTracked ? [{ name: "batchNo", label: t("Batch number") }, { name: "expiry", label: t("Expiry date"), type: "date" as const }] : []),
            { name: "note", label: t("Note (optional)"), wide: true },
          ]}
          onClose={() => setAdjusting(null)}
          onSubmit={async (v) => {
            await api.adjustStock({ productId: adjusting.id, action: v.action, quantity: amount(v.quantity), note: v.note, batchNo: v.batchNo ?? "", expiry: v.expiry || null });
            await Promise.all([products.reload(), moves.reload(), batches.reload()]);
          }}
        >
          <p className="text-sm text-gray-600">{t("In stock")}: <b className="text-gray-900">{number(adjusting.stock)}</b></p>
        </FormDialog>
      )}
      {moving && (
        <FormDialog
          title={`${t("Transfer")} — ${fullName(moving, all)}`}
          fields={[
            { name: "toBranchId", label: t("To branch"), type: "select", options: branches.filter((b) => b.id !== current).map((b) => ({ value: b.id, label: b.name })) },
            { name: "quantity", label: t("Quantity"), type: "number", required: true },
          ]}
          onClose={() => setMoving(null)}
          onSubmit={async (v) => {
            await api.transfer({ productId: moving.id, toBranchId: v.toBranchId, quantity: amount(v.quantity) });
            await Promise.all([products.reload(), moves.reload(), batches.reload()]);
          }}
        />
      )}
    </Page>
  );
}
