import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ImagePlus } from "lucide-react";
import { api, type Product, type ProductField } from "@/api";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { useBusiness } from "@/lib/business";
import { useLoad } from "@/lib/hooks";
import { fullName } from "./calc";
import { errorMessage } from "@/lib/errors";
import { parseAmount } from "@/lib/money";
import { DRAWING_KEYS, ProductIcon } from "./ProductIcon";

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const IMAGE_MAX_MB = 5;
const DRAWING_TYPES = ["bakery", "restaurant"];

/** Adds a product (no `item`), a variant of `parent`, or edits one. */
export function ProductDialog({ item, parent, onSaved, onClose }: { item: Product | null; parent?: Product | null; onSaved: (message: string) => void; onClose: () => void }) {
  const { business, t, has } = useBusiness();
  const comma = business.numberLocale === "de-DE" || business.numberLocale === "fr-FR";
  const shown = (n: number | undefined) => (n ? String(n).replace(".", comma ? "," : ".") : "");
  const base = item ?? parent ?? null;
  const [name, setName] = useState(base?.name ?? "");
  const [wholesale, setWholesale] = useState(shown(base?.wholesalePrice));
  const [packName, setPackName] = useState(base?.packName ?? "");
  const [packSize, setPackSize] = useState(shown(base?.packSize));
  const [serialTracked, setSerial] = useState(base?.serialTracked ?? false);
  const [warranty, setWarranty] = useState(base?.warrantyMonths ? String(base.warrantyMonths) : "");
  const [batchTracked, setBatch] = useState(base?.batchTracked ?? false);
  const [batchNo, setBatchNo] = useState("");
  const [expiry, setExpiry] = useState("");
  const [needsPrescription, setRx] = useState(base?.needsPrescription ?? false);
  const [parts, setParts] = useState(item?.parts.map((p) => ({ productId: p.productId, quantity: String(p.quantity) })) ?? []);
  const others = useLoad(() => api.products(true), []).data ?? [];
  const choices = others.filter((p) => !p.bundle && p.id !== item?.id && !others.some((v) => v.parentId === p.id));
  const bundle = parts.length > 0;
  const [variant, setVariant] = useState(item?.variant ?? "");
  const [price, setPrice] = useState(shown(base?.unitPrice));
  const [cost, setCost] = useState(shown(base?.costPrice));
  const [sku, setSku] = useState(item?.sku ?? "");
  const [barcode, setBarcode] = useState(item?.barcode ?? "");
  const [weighed, setWeighed] = useState(item?.weighed ?? false);
  const [trackStock, setTrackStock] = useState(item?.trackStock ?? (has("inventory") && business.type !== "restaurant"));
  const [opening, setOpening] = useState("");
  const [minStock, setMinStock] = useState(shown(base?.minStock));
  const [searchText, setSearchText] = useState(item?.searchText ?? "");
  const [categoryId, setCategoryId] = useState(base?.categoryId ?? business.categories[0]?.id ?? "");
  const [unit, setUnit] = useState(base?.unit ?? "");
  const [attributes, setAttributes] = useState<Record<string, string>>(Object.fromEntries(Object.entries(base?.attributes ?? {}).map(([k, v]) => [k, String(v)])));
  const [icon, setIcon] = useState(base?.icon ?? "");
  const [active, setActive] = useState(item?.active ?? true);
  // The picture is the stored image, a new file, or (when both are null) the drawing or letter.
  const [imageUrl, setImageUrl] = useState(item?.imageUrl ?? null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  // Set once the product exists, so trying again after a failed upload doesn't add it twice.
  const stored = useRef(item);
  const isVariant = !!(parent ?? item?.parentId);

  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const chooseFile = (f: File | undefined) => {
    if (fileInput.current) fileInput.current.value = "";
    if (!f) return;
    if (!IMAGE_TYPES.includes(f.type) || f.size > IMAGE_MAX_MB * 1024 * 1024) return setError(t("Choose a PNG, JPG, WebP or GIF image up to 5 MB."));
    setError(null);
    setFile(f);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const [unitPrice, costPrice, openingStock, min] = [price, cost, opening, minStock].map((v) => parseAmount(v, business.numberLocale));
    if (!name.trim()) return setError(t("Enter the product name."));
    if (isVariant && !variant.trim()) return setError(t("Name the variant, such as a size or colour"));
    if (!unitPrice) return setError(t("Enter a price above 0."));
    if (costPrice === null || openingStock === null || min === null) return setError(t("Enter amounts as numbers."));
    const [wholesalePrice, pack] = [wholesale, packSize].map((v) => parseAmount(v, business.numberLocale));
    const contents = parts.map((p) => ({ productId: p.productId, quantity: parseAmount(p.quantity, business.numberLocale) ?? 0 }));
    if (wholesalePrice === null || pack === null || contents.some((p) => p.quantity <= 0)) return setError(t("Enter amounts as numbers."));
    setSaving(true);
    setError(null);
    try {
      const input = {
        name: name.trim(), searchText: searchText.trim(), categoryId: categoryId || null, unit, unitPrice, attributes, icon, active,
        sku: sku.trim(), barcode: barcode.trim() || null, costPrice, weighed, trackStock, minStock: min,
        parentId: parent?.id ?? item?.parentId ?? null, variant: variant.trim(),
        wholesalePrice, packName: packName.trim(), packSize: pack, serialTracked, warrantyMonths: Math.min(Math.round(Number(warranty) || 0), 240), batchTracked, needsPrescription, parts: contents,
      };
      const saved = stored.current ? await api.updateProduct(stored.current.id, input) : await api.createProduct({ ...input, openingStock, batchNo: batchNo.trim(), expiry: expiry || undefined });
      stored.current = saved;
      if (file) await api.uploadImage(saved.id, file);
      else if (!imageUrl && saved.imageUrl) await api.removeImage(saved.id);
      onSaved(t("Saved"));
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  };

  const field = (f: ProductField) => {
    const props = { label: f.label, value: attributes[f.id] ?? "", onChange: (e: { target: { value: string } }) => setAttributes({ ...attributes, [f.id]: e.target.value }) };
    return f.type === "choice" ? (
      <SelectField {...props} key={f.id}>
        <option value="">—</option>
        {f.options.map((o) => <option key={o}>{o}</option>)}
      </SelectField>
    ) : (
      <TextField {...props} key={f.id} type={f.type} step="any" maxLength={200} />
    );
  };
  const check = (label: string, checked: boolean, set: (v: boolean) => void) => (
    <label className="flex items-center gap-2.5 text-sm text-gray-700">
      <input type="checkbox" checked={checked} onChange={(e) => set(e.target.checked)} className="h-4 w-4 accent-brand-600" />
      {label}
    </label>
  );
  const amountProps = { inputMode: "decimal" as const, maxLength: 15 };
  const picture = preview ?? imageUrl;

  return (
    <Modal
      open
      size="lg"
      title={parent ? `${t("Add variant")} — ${parent.name}` : item ? t("Edit product") : t("Add product")}
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>{t("Cancel")}</Button>
          <Button type="submit" form="product-form" disabled={saving}>{saving ? t("Saving…") : t("Save")}</Button>
        </div>
      }
    >
      <form id="product-form" onSubmit={submit} noValidate className="space-y-4">
        <Alert message={error} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label={t("Product name")} autoFocus={!parent} maxLength={100} value={name} disabled={!!parent} onChange={(e) => setName(e.target.value)} />
          {isVariant && <TextField label={t("Variant (size, colour…)")} autoFocus={!!parent} maxLength={60} value={variant} onChange={(e) => setVariant(e.target.value)} />}
        </div>
        <div className="grid gap-4 sm:grid-cols-4">
          <TextField label={`${t("Selling price")} (${business.currencySymbol})`} {...amountProps} value={price} onChange={(e) => setPrice(e.target.value)} />
          <TextField label={`${t("Cost price")} (${business.currencySymbol})`} {...amountProps} value={cost} onChange={(e) => setCost(e.target.value)} />
          <SelectField label={t("Category")} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">—</option>
            {business.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </SelectField>
          <SelectField label={t("Unit")} value={unit} onChange={(e) => setUnit(e.target.value)}>
            <option value="">—</option>
            {[...new Set([...business.units, ...(unit ? [unit] : [])])].map((u) => <option key={u} value={u}>{t(u)}</option>)}
          </SelectField>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label={t("SKU / product code")} maxLength={40} value={sku} onChange={(e) => setSku(e.target.value)} />
          <div className="flex items-end gap-2">
            <div className="flex-1"><TextField label={t("Barcode")} maxLength={60} value={barcode} onChange={(e) => setBarcode(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} /></div>
            <Button variant="secondary" onClick={() => setBarcode(`2${Date.now().toString().slice(-11)}`)}>{t("Generate")}</Button>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-4">
          <TextField label={`${t("Wholesale price")} (${business.currencySymbol})`} {...amountProps} value={wholesale} onChange={(e) => setWholesale(e.target.value)} />
          <TextField label={t("Pack name (Box, Carton…)")} maxLength={20} value={packName} onChange={(e) => setPackName(e.target.value)} />
          <TextField label={t("Pieces in a pack")} {...amountProps} value={packSize} onChange={(e) => setPackSize(e.target.value)} />
          {has("serials") && <TextField label={t("Warranty (months)")} inputMode="numeric" value={warranty} onChange={(e) => setWarranty(e.target.value)} />}
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {has("serials") && check(t("Ask for a serial number when sold"), serialTracked, setSerial)}
          {has("batches") && !bundle && check(t("Has batch numbers or expiry dates"), batchTracked, setBatch)}
          {has("prescriptions") && check(t("Needs a prescription"), needsPrescription, setRx)}
          {check(t("Sold by weight or measure (allows 1.5)"), weighed, setWeighed)}
          {has("inventory") && !bundle && check(t("Count stock"), trackStock, setTrackStock)}
        </div>
        {has("batches") && batchTracked && !item && (
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label={t("Batch number")} maxLength={40} value={batchNo} onChange={(e) => setBatchNo(e.target.value)} />
            <TextField label={t("Expiry date")} type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
          </div>
        )}
        {has("inventory") && !bundle && (trackStock || batchTracked) && (
          <div className="grid gap-4 sm:grid-cols-2">
            {!item && <TextField label={t("Stock on hand now")} {...amountProps} value={opening} onChange={(e) => setOpening(e.target.value)} />}
            <TextField label={t("Warn when stock is down to")} {...amountProps} value={minStock} onChange={(e) => setMinStock(e.target.value)} />
          </div>
        )}
        {!isVariant && (
          <fieldset className="space-y-2 rounded-xl border border-gray-200 p-3">
            <legend className="px-1 text-sm font-medium text-gray-700">{t("Bundle: made of other products (optional)")}</legend>
            {parts.map((part, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-sm">{choices.find((c) => c.id === part.productId) ? fullName(choices.find((c) => c.id === part.productId)!, others) : "…"}</span>
                <input className="control !w-24 text-right" inputMode="decimal" aria-label={t("Quantity")} value={part.quantity} onChange={(e) => setParts((l) => l.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))} />
                <Button variant="ghost" className="!py-1" onClick={() => setParts((l) => l.filter((_, j) => j !== i))}>{t("Remove")}</Button>
              </div>
            ))}
            <select className="control" aria-label={t("Add to bundle")} value="" onChange={(e) => e.target.value && setParts((l) => [...l, { productId: e.target.value, quantity: "1" }])}>
              <option value="">+ {t("Add to bundle")}</option>
              {choices.filter((c) => !parts.some((p) => p.productId === c.id)).map((c) => <option key={c.id} value={c.id}>{fullName(c, others)}</option>)}
            </select>
          </fieldset>
        )}
        {business.attributes.length > 0 && <div className="grid gap-4 sm:grid-cols-2">{business.attributes.map(field)}</div>}
        <TextField label={t("Extra search words (optional)")} maxLength={200} value={searchText} onChange={(e) => setSearchText(e.target.value)} />

        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-gray-700">{t("Picture (optional)")}</legend>
          {DRAWING_TYPES.includes(business.type) && (
            <div className="mb-2 flex flex-wrap gap-2">
              {DRAWING_KEYS.map((key) => (
                <button key={key} type="button" aria-label={key} aria-pressed={!picture && icon === key} onClick={() => { setIcon(icon === key ? "" : key); setFile(null); setImageUrl(null); }} className={`rounded-md border p-1 ${!picture && icon === key ? "border-brand-600 bg-brand-50" : "border-gray-200 hover:border-brand-300"}`}>
                  <ProductIcon item={{ name, icon: key, imageUrl: null }} className="h-9 w-9" />
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3">
            {preview ? <img src={preview} alt="" className="h-12 w-12 rounded-md object-cover" /> : <ProductIcon item={{ name, icon, imageUrl }} className="h-12 w-12" />}
            <Button variant="secondary" className="!py-1.5 text-xs" onClick={() => fileInput.current?.click()}><ImagePlus className="h-3.5 w-3.5" /> {t("Upload image")}</Button>
            {picture && <Button variant="ghost" className="!py-1.5 text-xs" onClick={() => { setFile(null); setImageUrl(null); }}>{t("Remove")}</Button>}
          </div>
          <input ref={fileInput} type="file" accept={IMAGE_TYPES.join(",")} aria-label={t("Upload image")} className="hidden" onChange={(e) => chooseFile(e.target.files?.[0])} />
        </fieldset>
        {check(t("Active: can be sold"), active, setActive)}
      </form>
    </Modal>
  );
}
