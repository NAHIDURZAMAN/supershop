import { useState } from "react";
import { PackageCheck, Pencil, Plus, Trash2 } from "lucide-react";
import { api, type Product, type Purchase, type Supplier } from "@/api";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { confirmDialog } from "@/components/ui/ConfirmDialog";
import { SelectField, TextField } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { Badge, FormDialog, Section, Stat, Table, Tabs, Toolbar } from "@/components/ui/kit";
import { fullName } from "@/features/calc";
import { Page, PayDialog, useAmount } from "@/features/shared";
import { PrintButton } from "@/features/Print";
import { useBusiness } from "@/lib/business";
import { errorMessage } from "@/lib/errors";
import { useLoad } from "@/lib/hooks";
import { contactOf, useContactFields } from "./CustomersPage";

export function PurchasesPage() {
  const { t, money, number, date } = useBusiness();
  const [tab, setTab] = useState<"purchases" | "suppliers">("purchases");
  const purchases = useLoad(() => api.purchases(), []);
  const suppliers = useLoad(() => api.suppliers(), []);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<Purchase | null>(null);
  const [supplier, setSupplier] = useState<{ item: Supplier | null } | null>(null);
  const fields = useContactFields();
  const reload = () => Promise.all([purchases.reload(), suppliers.reload()]);
  const list = purchases.data ?? [];
  const people = suppliers.data ?? [];

  return (
    <Page error={purchases.error ?? suppliers.error} loading={!purchases.data || !suppliers.data}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label={t("Goods received")} value={money(people.reduce((s, x) => s + x.purchases, 0))} />
        <Stat label={t("Owed to suppliers")} value={money(people.reduce((s, x) => s + x.due, 0))} />
        <Stat label={t("Orders on the way")} value={number(list.filter((p) => p.status === "ordered").length)} />
      </div>
      <Toolbar>
        <Tabs value={tab} onChange={setTab} tabs={[{ id: "purchases", label: t("Purchases") }, { id: "suppliers", label: t("Suppliers") }]} />
        <span className="ml-auto" />
        <PrintButton
          title={tab === "purchases" ? t("Purchases") : t("Suppliers")}
          disabled={tab === "purchases" ? !list.length : !people.length}
          sections={() => [
            tab === "purchases"
              ? { head: [t("No."), t("Date"), t("Supplier"), t("Status"), t("Total"), t("Paid")], figures: [4, 5], rows: list.map((p) => [`P${p.number}`, date(p.date), p.supplier, p.status === "received" ? t("Received") : t("Ordered"), money(p.total), money(p.paid)]) }
              : { head: [t("Name"), t("Phone"), t("Goods received"), t("Due")], figures: [2, 3], rows: people.map((s) => [s.name, s.phone, money(s.purchases), money(s.due)]) },
          ]}
        />
        <Button variant="secondary" onClick={() => setSupplier({ item: null })}><Plus className="h-4 w-4" /> {t("Add supplier")}</Button>
        <Button disabled={!people.length} title={people.length ? "" : t("Add a supplier first")} onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> {t("New purchase")}</Button>
      </Toolbar>
      <Section>
        {tab === "purchases" ? (
          <Table
            rows={list}
            empty={people.length ? t("No purchases yet.") : t("Add a supplier first")}
            onRow={setOpen}
            columns={[
              { head: t("No."), cell: (p) => <b className="text-gray-900">P{p.number}</b> },
              { head: t("Date"), cell: (p) => date(p.date) },
              { head: t("Supplier"), cell: (p) => p.supplier },
              { head: t("Status"), cell: (p) => <Badge tone={p.status === "received" ? "green" : "amber"}>{p.status === "received" ? t("Received") : t("Ordered")}</Badge> },
              { head: t("Total"), num: true, cell: (p) => money(p.total) },
              { head: t("Paid"), num: true, cell: (p) => money(p.paid) },
            ]}
          />
        ) : (
          <Table
            rows={people}
            empty={t("No suppliers yet.")}
            columns={[
              { head: t("Name"), cell: (s) => <b className="text-gray-900">{s.name}</b> },
              { head: t("Phone"), cell: (s) => s.phone || "—" },
              { head: t("Goods received"), num: true, cell: (s) => money(s.purchases) },
              { head: t("Due"), num: true, cell: (s) => (s.due ? <Badge tone="amber">{money(s.due)}</Badge> : "—") },
              { head: "", num: true, cell: (s) => <Button variant="ghost" className="!px-2 !py-1" aria-label={`${t("Edit")} ${s.name}`} onClick={() => setSupplier({ item: s })}><Pencil className="h-4 w-4" /></Button> },
            ]}
          />
        )}
      </Section>
      {supplier && (
        <FormDialog
          title={supplier.item ? t("Edit supplier") : t("Add supplier")}
          fields={fields}
          initial={supplier.item ? contactOf(supplier.item) : {}}
          onClose={() => setSupplier(null)}
          onSubmit={async (v) => {
            await api.saveSupplier(supplier.item?.id ?? null, v);
            await suppliers.reload();
          }}
        />
      )}
      {adding && <NewPurchase suppliers={people} onClose={() => setAdding(false)} onDone={reload} />}
      {open && <Detail purchase={open} onClose={() => setOpen(null)} onChange={async (next) => { setOpen(next); await reload(); }} />}
    </Page>
  );
}

function NewPurchase({ suppliers, onClose, onDone }: { suppliers: Supplier[]; onClose: () => void; onDone: () => Promise<unknown> }) {
  const { business, t, money, has } = useBusiness();
  const amount = useAmount();
  const products = useLoad(() => api.products(true), []);
  const all = products.data ?? [];
  const sellable = all.filter((p) => !all.some((v) => v.parentId === p.id));
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id ?? "");
  const [day, setDay] = useState(new Intl.DateTimeFormat("en-CA", { timeZone: business.timeZone }).format(new Date()));
  const [reference, setReference] = useState("");
  const [items, setItems] = useState<{ productId: string; quantity: string; unitCost: string; inPacks?: boolean; batchNo?: string; expiry?: string }[]>([]);
  const [paid, setPaid] = useState("");
  const methods = business.paymentMethods.filter((m) => m.active);
  const [methodId, setMethodId] = useState(methods[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const total = items.reduce((s, i) => s + (Number(i.quantity) || 0) * (Number(i.unitCost) || 0), 0);
  const add = (p: Product) => setItems((list) => (list.some((i) => i.productId === p.id) ? list : [...list, { productId: p.id, quantity: "1", unitCost: p.costPrice ? String(p.costPrice) : "" }]));
  const set = (i: number, patch: Partial<(typeof items)[number]>) => setItems((list) => list.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  const save = async (status: "ordered" | "received") => {
    setError(null);
    setBusy(true);
    try {
      const value = amount(paid);
      await api.createPurchase({ supplierId, date: day, reference, status, items: items.map((i) => {
        // Stock is counted in pieces: packs are turned into pieces and a cost per piece.
        const size = i.inPacks ? sellable.find((p) => p.id === i.productId)!.packSize : 1;
        return { productId: i.productId, quantity: Math.round(amount(i.quantity) * size * 1000) / 1000, unitCost: Math.round((amount(i.unitCost) / size) * 1000) / 1000, batchNo: i.batchNo ?? "", expiry: i.expiry || null };
      }), paid: value, ...(value > 0 && { methodId }) });
      await onDone();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      size="xl"
      title={t("New purchase")}
      onClose={onClose}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <span className="mr-auto text-sm">{t("Total")}: <b className="text-lg text-gray-900">{money(Math.round(total * 100) / 100)}</b></span>
          <Button variant="secondary" disabled={busy || !items.length} onClick={() => void save("ordered")}>{t("Save as order")}</Button>
          <Button disabled={busy || !items.length} onClick={() => void save("received")}><PackageCheck className="h-4 w-4" /> {t("Goods received")}</Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Alert message={error ?? products.error} />
        <div className="grid gap-3 sm:grid-cols-3">
          <SelectField label={t("Supplier")} value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </SelectField>
          <TextField label={t("Date")} type="date" value={day} onChange={(e) => setDay(e.target.value)} />
          <TextField label={t("Supplier's invoice no.")} maxLength={60} value={reference} onChange={(e) => setReference(e.target.value)} />
        </div>
        <select className="control" aria-label={t("Add a product")} value="" onChange={(e) => { const p = sellable.find((x) => x.id === e.target.value); if (p) add(p); }}>
          <option value="">+ {t("Add a product")}</option>
          {sellable.map((p) => <option key={p.id} value={p.id}>{fullName(p, all)}</option>)}
        </select>
        {items.map((item, i) => {
          const p = sellable.find((x) => x.id === item.productId)!;
          return (
            <div key={item.productId} className="flex flex-wrap items-center gap-2">
              <span className="min-w-[10rem] flex-1 text-sm font-medium text-gray-900">{fullName(p, all)}</span>
              {p.packSize > 1 && (
                <select className="control !w-auto" aria-label={t("Unit")} value={item.inPacks ? "pack" : "piece"} onChange={(e) => set(i, { inPacks: e.target.value === "pack", unitCost: "" })}>
                  <option value="piece">{p.unit ? t(p.unit) : t("Piece")}</option>
                  <option value="pack">{p.packName || t("Pack")} ({p.packSize})</option>
                </select>
              )}
              {has("batches") && p.batchTracked && (
                <>
                  <input className="control !w-28" placeholder={t("Batch number")} aria-label={t("Batch number")} value={item.batchNo ?? ""} onChange={(e) => set(i, { batchNo: e.target.value })} />
                  <input className="control !w-40" type="date" aria-label={t("Expiry date")} value={item.expiry ?? ""} onChange={(e) => set(i, { expiry: e.target.value })} />
                </>
              )}
              <input className="control !w-24 text-right" inputMode="decimal" aria-label={`${t("Quantity")} ${p.name}`} placeholder={t("Qty")} value={item.quantity} onChange={(e) => set(i, { quantity: e.target.value })} />
              <span className="text-gray-400">×</span>
              <input className="control !w-28 text-right" inputMode="decimal" aria-label={`${t("Cost price")} ${p.name}`} placeholder={t("Cost price")} value={item.unitCost} onChange={(e) => set(i, { unitCost: e.target.value })} />
              <button type="button" className="p-1 text-gray-400 hover:text-[#dc2626]" aria-label={`${t("Remove")} ${p.name}`} onClick={() => setItems((l) => l.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button>
            </div>
          );
        })}
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label={t("Paid now")} inputMode="decimal" placeholder="0" value={paid} onChange={(e) => setPaid(e.target.value)} />
          <SelectField label={t("Payment method")} value={methodId} onChange={(e) => setMethodId(e.target.value)}>
            {methods.map((m) => <option key={m.id} value={m.id}>{t(m.name)}</option>)}
          </SelectField>
        </div>
      </div>
    </Modal>
  );
}

function Detail({ purchase, onClose, onChange }: { purchase: Purchase; onClose: () => void; onChange: (p: Purchase | null) => Promise<void> }) {
  const { t, money, number } = useBusiness();
  const amount = useAmount();
  const [action, setAction] = useState<"pay" | "return" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const due = Math.round((purchase.total - purchase.paid) * 1000) / 1000;
  const received = purchase.status === "received";
  const attempt = async (work: () => Promise<Purchase | null>) => {
    try {
      await onChange(await work());
    } catch (err) {
      setError(errorMessage(err));
    }
  };
  const cancel = async () => {
    if (!(await confirmDialog({ title: t("Cancel order"), confirmLabel: t("Cancel order"), cancelLabel: t("Close"), message: `P${purchase.number}` }))) return;
    await attempt(async () => (await api.cancelPurchase(purchase.id), null));
  };
  const returnable = purchase.items.filter((i) => i.quantity > i.returned);
  if (action === "pay") return <PayDialog title={`P${purchase.number}`} due={due} onClose={() => setAction(null)} onPay={async (value, methodId) => onChange(await api.payPurchase(purchase.id, { amount: value, methodId }))} />;
  if (action === "return") {
    return (
      <FormDialog
        title={`${t("Return to supplier")} — P${purchase.number}`}
        fields={returnable.map((i) => ({ name: i.id, label: `${i.name} (${t("up to")} ${number(i.quantity - i.returned)})`, type: "number" as const, wide: true }))}
        onClose={() => setAction(null)}
        onSubmit={async (v) => onChange(await api.returnPurchase(purchase.id, returnable.map((i) => ({ itemId: i.id, quantity: amount(v[i.id]) })).filter((i) => i.quantity > 0)))}
      />
    );
  }
  return (
    <Modal
      open
      size="lg"
      title={`P${purchase.number} — ${purchase.supplier}`}
      onClose={onClose}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          {!received && purchase.paid === 0 && <Button variant="ghost" className="mr-auto !text-[#dc2626]" onClick={() => void cancel()}>{t("Cancel order")}</Button>}
          {received && returnable.length > 0 && <Button variant="secondary" onClick={() => setAction("return")}>{t("Return to supplier")}</Button>}
          {due > 0 && <Button variant="secondary" onClick={() => setAction("pay")}>{t("Pay supplier")}</Button>}
          {!received && <Button onClick={() => void attempt(() => api.receivePurchase(purchase.id))}><PackageCheck className="h-4 w-4" /> {t("Goods received")}</Button>}
        </div>
      }
    >
      <div className="space-y-3">
        <Alert message={error} />
        {purchase.reference && <p className="text-sm text-gray-600">{t("Supplier's invoice no.")}: {purchase.reference}</p>}
        <Section>
          <Table rows={purchase.items} empty="" columns={[
            { head: t("Product"), cell: (i) => i.name },
            { head: t("Qty"), num: true, cell: (i) => <>{number(i.quantity)}{i.returned > 0 && <span className="text-[#dc2626]"> −{number(i.returned)}</span>}</> },
            { head: t("Cost price"), num: true, cell: (i) => money(i.unitCost) },
          ]} />
        </Section>
        <p className="text-right text-sm">{t("Total")} <b>{money(purchase.total)}</b> · {t("Paid")} <b>{money(purchase.paid)}</b> · {t("Due")} <b>{money(due)}</b></p>
      </div>
    </Modal>
  );
}
