import { useState } from "react";
import { Download, Banknote, Pencil, Plus } from "lucide-react";
import { api, type Contact, type Customer } from "@/api";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Badge, FormDialog, SearchBox, Section, Stat, Table, Toolbar, type FormField } from "@/components/ui/kit";
import { Page, PayDialog } from "@/features/shared";
import { PrintButton } from "@/features/Print";
import { useBusiness } from "@/lib/business";
import { downloadCsv } from "@/lib/csv";
import { useLoad } from "@/lib/hooks";

export function useContactFields(): FormField[] {
  const { t } = useBusiness();
  return [
    { name: "name", label: t("Name"), required: true },
    { name: "phone", label: t("Phone"), type: "tel" },
    { name: "email", label: t("Email"), type: "email" },
    { name: "address", label: t("Address") },
    { name: "notes", label: t("Notes"), type: "textarea", wide: true },
  ];
}
export const contactOf = ({ name, phone, email, address, notes }: Contact) => ({ name, phone, email, address, notes });

export function CustomersPage() {
  const { t, money, number, date, has } = useBusiness();
  const fields: FormField[] = [
    ...useContactFields(),
    { name: "wholesale", label: t("Price level"), type: "select", options: [{ value: "no", label: t("Retail price") }, { value: "yes", label: t("Wholesale price") }] },
    { name: "discountPercent", label: t("Standing discount (%)"), type: "number" },
  ];
  const { data, error, reload } = useLoad(() => api.customers(), []);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<{ item: Customer | null } | null>(null);
  const [open, setOpen] = useState<Customer | null>(null);
  const [paying, setPaying] = useState<Customer | null>(null);
  const all = data ?? [];
  const rows = all.filter((c) => `${c.name} ${c.phone} ${c.email}`.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <Page error={error} loading={!data}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label={t("Customers")} value={number(all.length)} />
        <Stat label={t("Total purchases")} value={money(all.reduce((s, c) => s + c.purchases, 0))} />
        <Stat label={t("Owed by customers")} value={money(all.reduce((s, c) => s + c.due, 0))} />
      </div>
      <Toolbar>
        <SearchBox value={query} onChange={setQuery} placeholder={t("Name, phone or email")} />
        <Button variant="secondary" disabled={!all.length} onClick={() => downloadCsv("customers.csv", [["Name", "Phone", "Email", "Address", "Purchases", "Due"], ...all.map((c) => [c.name, c.phone, c.email, c.address, c.purchases, c.due])])}>
          <Download className="h-4 w-4" /> {t("Export")}
        </Button>
        <PrintButton
          title={t("Customers")}
          disabled={!all.length}
          sections={() => [{
            head: [t("Name"), t("Phone"), t("Total purchases"), t("Due")],
            figures: [2, 3],
            rows: [...all.map((c) => [c.name, c.phone, money(c.purchases), money(c.due)]), [t("Total"), "", money(all.reduce((s, c) => s + c.purchases, 0)), money(all.reduce((s, c) => s + c.due, 0))]],
          }]}
        />
        <Button onClick={() => setEditing({ item: null })}><Plus className="h-4 w-4" /> {t("Add customer")}</Button>
      </Toolbar>
      <Section>
        <Table
          rows={rows}
          empty={t("No customers yet.")}
          onRow={setOpen}
          columns={[
            { head: t("Name"), cell: (c) => <span className="flex items-center gap-2"><b className="text-gray-900">{c.name}</b>{c.wholesale && <Badge tone="brand">{t("Wholesale")}</Badge>}</span> },
            ...(has("loyalty") ? [{ head: t("Points"), num: true, cell: (c: Customer) => number(c.points) }] : []),
            { head: t("Phone"), cell: (c) => c.phone || "—" },
            { head: t("Memos"), num: true, cell: (c) => number(c.memos) },
            { head: t("Total purchases"), num: true, cell: (c) => money(c.purchases) },
            { head: t("Due"), num: true, cell: (c) => (c.due > 0 ? <Badge tone="amber">{money(c.due)}</Badge> : "—") },
            {
              head: "",
              num: true,
              cell: (c) => (
                <span className="inline-flex gap-1" onClick={(e) => e.stopPropagation()}>
                  {c.due > 0 && <Button variant="secondary" className="!py-1" onClick={() => setPaying(c)}><Banknote className="h-4 w-4" /> {t("Collect")}</Button>}
                  <Button variant="ghost" className="!px-2 !py-1" aria-label={`${t("Edit")} ${c.name}`} onClick={() => setEditing({ item: c })}><Pencil className="h-4 w-4" /></Button>
                </span>
              ),
            },
          ]}
        />
      </Section>
      {editing && (
        <FormDialog
          title={editing.item ? t("Edit customer") : t("Add customer")}
          fields={fields}
          initial={editing.item ? { ...contactOf(editing.item), wholesale: editing.item.wholesale ? "yes" : "no", discountPercent: editing.item.discountPercent ? String(editing.item.discountPercent) : "" } : {}}
          onClose={() => setEditing(null)}
          onSubmit={async (v) => {
            const percent = Number(v.discountPercent || 0);
            if (!(percent >= 0 && percent <= 100)) throw new Error(t("Enter amounts as numbers."));
            await api.saveCustomer(editing.item?.id ?? null, { name: v.name, phone: v.phone, email: v.email, address: v.address, notes: v.notes, wholesale: v.wholesale === "yes", discountPercent: percent });
            await reload();
          }}
        />
      )}
      {paying && (
        <PayDialog title={`${t("Collect due")} — ${paying.name}`} due={paying.due} onClose={() => setPaying(null)} onPay={async (amount, methodId) => { await api.payCustomer(paying.id, { amount, methodId }); await reload(); }} />
      )}
      {open && <History customer={open} onClose={() => setOpen(null)} date={date} />}
    </Page>
  );
}

function History({ customer, onClose, date }: { customer: Customer; onClose: () => void; date: (v: string) => string }) {
  const { t, money } = useBusiness();
  const { data } = useLoad(() => api.customer(customer.id), [customer.id]);
  return (
    <Modal open size="lg" title={customer.name} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-gray-600">{[customer.phone, customer.email, customer.address].filter(Boolean).join(" · ") || "—"}</p>
        {customer.notes && <p className="rounded-lg bg-gray-50 p-3 text-sm">{customer.notes}</p>}
        <Section title={t("Purchase history")}>
          <Table rows={data?.sales ?? []} empty={t("Nothing yet.")} columns={[
            { head: t("Memo"), cell: (s) => `#${s.memoNo}` },
            { head: t("Date"), cell: (s) => date(s.date) },
            { head: t("Total"), num: true, cell: (s) => (s.voided ? <Badge tone="red">{t("VOID")}</Badge> : money(s.total)) },
            { head: t("Due"), num: true, cell: (s) => (s.due ? money(s.due) : "—") },
          ]} />
        </Section>
        <Section title={t("Payment history")}>
          <Table rows={data?.payments ?? []} empty={t("Nothing yet.")} columns={[
            { head: t("Date"), cell: (p) => date(p.date) },
            { head: t("Payment method"), cell: (p) => t(p.method) },
            { head: t("Amount"), num: true, cell: (p) => money(p.amount) },
          ]} />
        </Section>
      </div>
    </Modal>
  );
}
