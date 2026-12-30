import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ImagePlus } from "lucide-react";
import { api, type FoodCategory as FoodMenuCategory, type FoodItem as FoodMenuItem } from "@/api";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { errorMessage } from "@/lib/errors";
import { parsePrice } from "./calc";
import { DRAWING_KEYS, FoodIcon } from "./FoodIcon";
import { CATEGORIES } from "./MenuPanel";

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const IMAGE_MAX_MB = 5;

/** Adds a food (no `item`) or edits one. */
export function FoodItemDialog({
  item,
  onSaved,
  onClose,
}: {
  item: FoodMenuItem | null;
  onSaved: (message: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(item?.name ?? "");
  const [price, setPrice] = useState(item ? String(item.unitPrice) : "");
  const [nameEn, setNameEn] = useState(item?.nameEn ?? "");
  const [category, setCategory] = useState<FoodMenuCategory>(item?.category ?? "snacks");
  const [icon, setIcon] = useState(item?.icon ?? DRAWING_KEYS[0]);
  const [active, setActive] = useState(item?.active ?? true);
  // The picture is the stored image, a new file, or (when both are null) the chosen drawing.
  const [imageUrl, setImageUrl] = useState(item?.imageUrl ?? null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  // Set once the food exists, so trying again after a failed picture upload doesn't add it twice.
  const stored = useRef(item);

  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const unitPrice = parsePrice(price);
  const nameError = /\p{L}/u.test(name) ? null : "Enter the food name.";
  const priceError = unitPrice === null ? "Enter a price above 0 (up to 99,999.99, at most 2 decimals)." : null;

  const chooseFile = (f: File | undefined) => {
    if (fileInput.current) fileInput.current.value = "";
    if (!f) return;
    if (!IMAGE_TYPES.includes(f.type)) return setError("Choose a PNG, JPG, WebP or GIF image.");
    if (f.size > IMAGE_MAX_MB * 1024 * 1024) return setError(`The image must be ${IMAGE_MAX_MB} MB or smaller.`);
    setError(null);
    setFile(f);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setChecked(true);
    if (nameError || unitPrice === null) return;
    setSaving(true);
    setError(null);
    try {
      const input = { name: name.trim(), nameEn: nameEn.trim(), category, unitPrice, icon, active };
      const saved = stored.current ? await api.updateFood(stored.current.id, input) : await api.createFood(input);
      stored.current = saved;
      if (file) await api.uploadImage(saved.id, file);
      else if (!imageUrl && saved.imageUrl) await api.removeImage(saved.id);
      onSaved(item ? `“${saved.name}” updated` : `“${saved.name}” added to the menu`);
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  };

  const picture = preview ?? imageUrl;
  return (
    <Modal open size="lg" title={item ? "Edit Food" : "Add New Food"} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <Alert message={error} />
        <div>
          <TextField label="Food name" placeholder="Bengali or English" required autoFocus maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
          {checked && nameError && <p className="mt-1 text-xs text-red-600">{nameError}</p>}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <TextField label="Unit price (BDT)" inputMode="decimal" placeholder="0" required maxLength={12} value={price} onChange={(e) => setPrice(e.target.value)} />
            {(checked || price.trim() !== "") && priceError && <p className="mt-1 text-xs text-red-600">{priceError}</p>}
          </div>
          <SelectField label="Category" value={category} onChange={(e) => setCategory(e.target.value as FoodMenuCategory)}>
            {CATEGORIES.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </SelectField>
        </div>
        <TextField
          label="English search words (optional)"
          hint="Lets people find a Bengali name with an English keyboard. Not shown on the menu."
          maxLength={200}
          value={nameEn}
          onChange={(e) => setNameEn(e.target.value)}
        />

        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-gray-700">Picture (optional)</legend>
          <div className="flex flex-wrap gap-2">
            {DRAWING_KEYS.map((key) => {
              const chosen = !picture && icon === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-label={`Picture: ${key.replace("-", " ")}`}
                  aria-pressed={chosen}
                  onClick={() => {
                    setIcon(key);
                    setFile(null);
                    setImageUrl(null);
                  }}
                  className={`rounded-md border p-1 ${chosen ? "border-violet-600 bg-violet-50" : "border-gray-200 hover:border-violet-300"}`}
                >
                  <FoodIcon item={{ icon: key, category, imageUrl: null }} className="h-9 w-9" />
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex items-center gap-3">
            {picture && (
              <span className="rounded-md border border-violet-600 bg-violet-50 p-1">
                {preview ? (
                  <img src={preview} alt="" className="h-12 w-12 rounded-md object-cover" />
                ) : (
                  <FoodIcon item={{ icon, category, imageUrl }} className="h-12 w-12" />
                )}
              </span>
            )}
            <Button type="button" variant="secondary" className="py-1.5 text-xs" onClick={() => fileInput.current?.click()}>
              <ImagePlus className="h-3.5 w-3.5" /> {picture ? "Change image" : "Upload image"}
            </Button>
            <span className="text-xs text-gray-500">PNG, JPG, WebP or GIF, up to {IMAGE_MAX_MB} MB</span>
          </div>
          <input ref={fileInput} type="file" accept={IMAGE_TYPES.join(",")} aria-label="Food image" className="hidden" onChange={(e) => chooseFile(e.target.files?.[0])} />
        </fieldset>

        <label className="flex items-center gap-2.5 text-sm text-gray-700">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="h-4 w-4 accent-violet-600" />
          Active — can be sold at the counter
        </label>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Saving…" : item ? "Save changes" : "Add food"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
