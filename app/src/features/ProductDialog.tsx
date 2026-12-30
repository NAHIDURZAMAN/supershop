import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ImagePlus } from "lucide-react";
import { api, type Product, type ProductField } from "@/api";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { useBusiness } from "@/lib/business";
import { errorMessage } from "@/lib/errors";
import { parseAmount } from "@/lib/money";
import { DRAWING_KEYS, ProductIcon } from "./ProductIcon";

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const IMAGE_MAX_MB = 5;
const DRAWING_TYPES = ["bakery", "restaurant"];

/** Adds a product (no `item`) or edits one, with the fields this business chose. */
export function ProductDialog({ item, onSaved, onClose }: { item: Product | null; onSaved: (message: string) => void; onClose: () => void }) {
  const { business, t } = useBusiness();
  const [name, setName] = useState(item?.name ?? "");
  const [price, setPrice] = useState(item ? String(item.unitPrice).replace(".", business.numberLocale === "de-DE" || business.numberLocale === "fr-FR" ? "," : ".") : "");
  const [searchText, setSearchText] = useState(item?.searchText ?? "");
  const [categoryId, setCategoryId] = useState(item?.categoryId ?? business.categories[0]?.id ?? "");
  const [unit, setUnit] = useState(item?.unit ?? "");
  const [attributes, setAttributes] = useState<Record<string, string>>(Object.fromEntries(Object.entries(item?.attributes ?? {}).map(([k, v]) => [k, String(v)])));
  const [icon, setIcon] = useState(item?.icon ?? "");
  const [active, setActive] = useState(item?.active ?? true);
  // The picture is the stored image, a new file, or (when both are null) the drawing or letter.
  const [imageUrl, setImageUrl] = useState(item?.imageUrl ?? null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  // Set once the product exists, so trying again after a failed upload doesn't add it twice.
  const stored = useRef(item);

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
    const unitPrice = parseAmount(price, business.numberLocale);
    if (!name.trim()) return setError(t("Enter the product name."));
    if (!unitPrice) return setError(t("Enter a price above 0."));
    setSaving(true);
    setError(null);
    try {
      const input = { name: name.trim(), searchText: searchText.trim(), categoryId: categoryId || null, unit, unitPrice, attributes, icon, active };
      const saved = stored.current ? await api.updateProduct(stored.current.id, input) : await api.createProduct(input);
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
        {f.options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </SelectField>
    ) : (
      <TextField {...props} key={f.id} type={f.type} step="any" maxLength={200} />
    );
  };

  const picture = preview ?? imageUrl;
  return (
    <Modal open size="lg" title={item ? t("Edit product") : t("Add product")} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <Alert message={error} />
        <TextField label={t("Product name")} autoFocus maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label={`${t("Price")} (${business.currencySymbol})`} inputMode="decimal" maxLength={15} value={price} onChange={(e) => setPrice(e.target.value)} />
          <SelectField label={t("Category")} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">—</option>
            {business.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </SelectField>
          <SelectField label={t("Unit")} value={unit} onChange={(e) => setUnit(e.target.value)}>
            <option value="">—</option>
            {[...new Set([...business.units, ...(unit ? [unit] : [])])].map((u) => (
              <option key={u} value={u}>
                {t(u)}
              </option>
            ))}
          </SelectField>
        </div>
        {business.attributes.length > 0 && <div className="grid gap-4 sm:grid-cols-2">{business.attributes.map(field)}</div>}
        <TextField label={t("Extra search words (optional)")} maxLength={200} value={searchText} onChange={(e) => setSearchText(e.target.value)} />

        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-gray-700">{t("Picture (optional)")}</legend>
          {DRAWING_TYPES.includes(business.type) && (
            <div className="mb-2 flex flex-wrap gap-2">
              {DRAWING_KEYS.map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-label={key}
                  aria-pressed={!picture && icon === key}
                  onClick={() => {
                    setIcon(icon === key ? "" : key);
                    setFile(null);
                    setImageUrl(null);
                  }}
                  className={`rounded-md border p-1 ${!picture && icon === key ? "border-violet-600 bg-violet-50" : "border-gray-200 hover:border-violet-300"}`}
                >
                  <ProductIcon item={{ name, icon: key, imageUrl: null }} className="h-9 w-9" />
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3">
            {preview ? <img src={preview} alt="" className="h-12 w-12 rounded-md object-cover" /> : <ProductIcon item={{ name, icon, imageUrl }} className="h-12 w-12" />}
            <Button type="button" variant="secondary" className="py-1.5 text-xs" onClick={() => fileInput.current?.click()}>
              <ImagePlus className="h-3.5 w-3.5" /> {t("Upload image")}
            </Button>
            {picture && (
              <Button type="button" variant="ghost" className="py-1.5 text-xs" onClick={() => { setFile(null); setImageUrl(null); }}>
                {t("Remove")}
              </Button>
            )}
          </div>
          <input ref={fileInput} type="file" accept={IMAGE_TYPES.join(",")} aria-label={t("Upload image")} className="hidden" onChange={(e) => chooseFile(e.target.files?.[0])} />
        </fieldset>

        <label className="flex items-center gap-2.5 text-sm text-gray-700">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="h-4 w-4 accent-violet-600" />
          {t("Active: can be sold")}
        </label>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? t("Saving…") : t("Save")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
