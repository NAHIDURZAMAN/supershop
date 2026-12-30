import { useRef, useState } from "react";
import { Barcode, Download, FolderTree, Layers, Pencil, Percent, Plus, Trash2, Upload } from "lucide-react";
import { api, type Product } from "@/api";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { confirmDialog } from "@/components/ui/ConfirmDialog";
import { Modal } from "@/components/ui/Modal";
import { Badge, FormDialog, SearchBox, Section, Table, Toolbar } from "@/components/ui/kit";
import { useToasts } from "@/components/ui/Toast";
import { fullName, matchesSearch } from "@/features/calc";
import { CategoriesDialog } from "@/features/CategoriesDialog";
import { LabelsDialog } from "@/features/Labels";
import { ProductDialog } from "@/features/ProductDialog";
import { ProductIcon } from "@/features/ProductIcon";
import { Page } from "@/features/shared";
import { useBusiness } from "@/lib/business";
import { downloadCsv, parseCsv } from "@/lib/csv";
import { errorMessage } from "@/lib/errors";
import { useLoad } from "@/lib/hooks";

const HEAD = ["name", "price", "cost", "category", "sku", "barcode", "unit", "stock", "minStock"];

export function ProductsPage() {
  const { business, reload, t, has, money, number } = useBusiness();
  const { toasts, push } = useToasts();
  const { data, error, reload: load } = useLoad(() => api.products(true), []);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [dialog, setDialog] = useState<{ item: Product | null; parent?: Product } | null>(null);
  const [tool, setTool] = useState<"categories" | "labels" | "prices" | null>(null);
  const [importErrors, setImportErrors] = useState<string[] | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const all = data ?? [];
  const nameOf = (p: Product) => fullName(p, all);
  const categoryName = (id: string | null) => business.categories.find((c) => c.id === id)?.name ?? "—";
  // Each variant right after its product.
  const ordered = all.filter((p) => !p.parentId).flatMap((p) => [p, ...all.filter((v) => v.parentId === p.id)]);
  const rows = ordered.filter((p) => (!category || p.categoryId === category) && matchesSearch({ ...p, name: nameOf(p) }, query, business.attributes));

  const run = async (action: () => Promise<string>) => {
    try {
      push(await action(), "success");
      await load();
    } catch (err) {
      push(errorMessage(err));
    }
  };
  const remove = async (item: Product) => {
    if (!(await confirmDialog({ title: t("Delete product"), confirmLabel: t("Delete"), cancelLabel: t("Cancel"), message: `${nameOf(item)}: ${t("Delete it? Memos already made keep its name and price.")}` }))) return;
    await run(async () => {
      await api.removeProduct(item.id);
      return t("Deleted");
    });
  };
  const exportCsv = () =>
    downloadCsv("products.csv", [HEAD, ...all.filter((p) => !p.parentId).map((p) => [p.name, p.unitPrice, p.costPrice, p.categoryId ? categoryName(p.categoryId) : "", p.sku, p.barcode, p.unit, p.stock, p.minStock])]);
  const importCsv = async (f: File) => {
    try {
      const result = await api.importProducts(parseCsv(await f.text()));
      if (result.errors.length) return setImportErrors(result.errors);
      await Promise.all([load(), reload()]);
      push(`${t("Imported")}: ${result.created} ${t("new")}, ${result.updated} ${t("changed")}`, "success");
    } catch (err) {
      setImportErrors([errorMessage(err)]);
    }
  };

  return (
    <Page error={error} loading={!data}>
      {toasts}
      <Toolbar>
        <SearchBox value={query} onChange={setQuery} placeholder={t("Name, SKU or barcode")} />
        <select className="control !w-auto" aria-label={t("Category")} value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">{t("All categories")}</option>
          {business.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <Button onClick={() => setDialog({ item: null })}><Plus className="h-4 w-4" /> {t("Add product")}</Button>
      </Toolbar>
      <Toolbar>
        <Button variant="secondary" onClick={() => setTool("categories")}><FolderTree className="h-4 w-4" /> {t("Categories")}</Button>
        <Button variant="secondary" onClick={() => setTool("prices")}><Percent className="h-4 w-4" /> {t("Change prices")}</Button>
        <Button variant="secondary" onClick={() => setTool("labels")}><Barcode className="h-4 w-4" /> {t("Labels")}</Button>
        <Button variant="secondary" onClick={() => file.current?.click()}><Upload className="h-4 w-4" /> {t("Import")}</Button>
        <Button variant="secondary" onClick={exportCsv}><Download className="h-4 w-4" /> {t("Export")}</Button>
        <input ref={file} type="file" accept=".csv,text/csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importCsv(f); e.target.value = ""; }} />
      </Toolbar>
      <Section title={`${t("Products")} (${all.length})`}>
        <Table
          rows={rows}
          empty={t("No products match.")}
          columns={[
            {
              head: t("Product name"),
              cell: (p) => (
                <div className={`flex min-w-[14rem] items-center gap-3 ${p.parentId ? "pl-8" : ""} ${p.active ? "" : "opacity-50"}`}>
                  <ProductIcon item={p} className="h-9 w-9 shrink-0" />
                  <span>
                    <span className="block font-medium text-gray-900">{p.parentId ? p.variant : p.name}</span>
                    <span className="block text-xs text-gray-500">{[categoryName(p.categoryId), ...business.attributes.map((f) => p.attributes[f.id]).filter(Boolean)].join(" · ")}</span>
                  </span>
                </div>
              ),
            },
            { head: t("SKU / barcode"), cell: (p) => <span className="text-xs text-gray-500">{[p.sku, p.barcode].filter(Boolean).join(" · ") || "—"}</span> },
            { head: t("Cost"), num: true, cell: (p) => (p.costPrice ? money(p.costPrice) : "—") },
            { head: t("Price"), num: true, cell: (p) => <b className="text-gray-900">{money(p.unitPrice)}</b> },
            ...(has("inventory") ? [{ head: t("Stock"), num: true, cell: (p: Product) => (p.trackStock ? <Badge tone={p.stock <= 0 ? "red" : p.stock <= p.minStock ? "amber" : "gray"}>{number(p.stock)}</Badge> : "—") }] : []),
            {
              head: t("Status"),
              cell: (p) => (
                <button role="switch" aria-checked={p.active} aria-label={`${nameOf(p)}: ${t("Active")}`} onClick={() => void run(async () => { await api.updateProduct(p.id, { active: !p.active }); return t("Saved"); })}>
                  <Badge tone={p.active ? "green" : "gray"}>{p.active ? t("Active") : t("Inactive")}</Badge>
                </button>
              ),
            },
            {
              head: "",
              num: true,
              cell: (p) => (
                <span className="inline-flex gap-0.5">
                  {!p.parentId && <Button variant="ghost" className="!px-2 !py-1.5" aria-label={`${t("Add variant")} ${p.name}`} title={t("Add variant")} onClick={() => setDialog({ item: null, parent: p })}><Layers className="h-4 w-4" /></Button>}
                  <Button variant="ghost" className="!px-2 !py-1.5" aria-label={`${t("Edit")} ${nameOf(p)}`} title={t("Edit")} onClick={() => setDialog({ item: p })}><Pencil className="h-4 w-4" /></Button>
                  <Button variant="ghost" className="!px-2 !py-1.5 hover:!text-[#dc2626]" aria-label={`${t("Delete")} ${nameOf(p)}`} title={t("Delete")} onClick={() => void remove(p)}><Trash2 className="h-4 w-4" /></Button>
                </span>
              ),
            },
          ]}
        />
      </Section>

      {tool === "categories" && <CategoriesDialog onClose={() => { setTool(null); void reload(); void load(); }} />}
      {tool === "labels" && <LabelsDialog products={rows} nameOf={nameOf} onClose={() => setTool(null)} />}
      {tool === "prices" && (
        <FormDialog
          title={t("Change prices")}
          submit={t("Change prices")}
          fields={[
            { name: "categoryId", label: t("Category"), type: "select", options: [{ value: "", label: t("All categories") }, ...business.categories.map((c) => ({ value: c.id, label: c.name }))] },
            { name: "percent", label: t("Percent (-10 lowers by 10%)"), required: true },
          ]}
          onClose={() => setTool(null)}
          onSubmit={async (v) => {
            const percent = Number(v.percent);
            if (!Number.isFinite(percent)) throw new Error(t("Enter amounts as numbers."));
            const { updated } = await api.changePrices(v.categoryId || null, percent);
            push(`${updated} ${t("Products")} — ${t("Saved")}`, "success");
            await load();
          }}
        />
      )}
      {importErrors && (
        <Modal open title={t("Nothing was imported")} onClose={() => setImportErrors(null)}>
          <div className="space-y-3">
            <Alert message={t("Fix these rows and import the file again.")} />
            <ul className="space-y-1 text-sm text-gray-700">{importErrors.map((e) => <li key={e}>{e}</li>)}</ul>
            <p className="text-xs text-gray-500">{t("Columns")}: {HEAD.join(", ")}</p>
          </div>
        </Modal>
      )}
      {dialog && (
        <ProductDialog
          item={dialog.item}
          parent={dialog.parent}
          onClose={() => { setDialog(null); void load(); }}
          onSaved={(message) => { setDialog(null); push(message, "success"); void load(); }}
        />
      )}
    </Page>
  );
}
