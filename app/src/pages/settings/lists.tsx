import { useState, type FormEvent } from "react";
import { api, type FieldType } from "@/api";
import { Button } from "@/components/ui/Button";
import { confirmDialog } from "@/components/ui/ConfirmDialog";
import { SelectField, TextField } from "@/components/ui/Field";
import { useBusiness } from "@/lib/business";
import { CARD, type Run } from "../SettingsPage";

const TYPES: Record<FieldType, string> = { text: "Text", number: "Number", date: "Date", choice: "Choice" };

/** The fields this business keeps about its products: size, brand, expiry date… */
export function FieldsTab({ run }: { run: Run }) {
  const { business, reload, t } = useBusiness();
  const [label, setLabel] = useState("");
  const [type, setType] = useState<FieldType>("text");
  const [options, setOptions] = useState("");
  const change = (action: () => Promise<unknown>) => run(async () => { await action(); await reload(); });
  const add = async (e: FormEvent) => {
    e.preventDefault();
    const list = type === "choice" ? options.split(",").map((o) => o.trim()).filter(Boolean) : [];
    if (await change(() => api.addField({ label, type, options: list }))) {
      setLabel("");
      setOptions("");
    }
  };
  return (
    <div className={CARD}>
      <ul className="divide-y divide-gray-100">
        {business.attributes.map((f) => (
          <li key={f.id} className="flex items-center gap-3 py-2 text-sm text-gray-700">
            <span className="mr-auto">
              <span className="font-medium text-gray-900">{f.label}</span> · {t(TYPES[f.type])}
              {f.options.length > 0 && `: ${f.options.join(", ")}`}
            </span>
            <Button
              variant="ghost"
              onClick={async () => {
                const sure = await confirmDialog({ title: f.label, message: t("Delete this field and its values on all products?"), confirmLabel: t("Delete"), cancelLabel: t("Cancel") });
                if (sure) await change(() => api.removeField(f.id));
              }}
            >
              {t("Delete")}
            </Button>
          </li>
        ))}
        {business.attributes.length === 0 && <li className="py-2 text-sm text-gray-500">{t("No extra fields yet.")}</li>}
      </ul>
      <form onSubmit={add} className="grid items-end gap-3 sm:grid-cols-[2fr_1fr_2fr_auto]">
        <TextField label={t("Field name")} required maxLength={40} value={label} onChange={(e) => setLabel(e.target.value)} />
        <SelectField label={t("Kind")} value={type} onChange={(e) => setType(e.target.value as FieldType)}>
          {(Object.keys(TYPES) as FieldType[]).map((k) => (
            <option key={k} value={k}>{t(TYPES[k])}</option>
          ))}
        </SelectField>
        <TextField label={t("Choices, separated by commas")} disabled={type !== "choice"} value={options} onChange={(e) => setOptions(e.target.value)} />
        <Button type="submit">{t("Add")}</Button>
      </form>
    </div>
  );
}

export function PaymentsTab({ run }: { run: Run }) {
  const { business, reload, t } = useBusiness();
  const [name, setName] = useState("");
  const [isCash, setCash] = useState(false);
  const change = (action: () => Promise<unknown>) => run(async () => { await action(); await reload(); });
  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (await change(() => api.addMethod({ name, isCash }))) {
      setName("");
      setCash(false);
    }
  };
  return (
    <div className={CARD}>
      <h2 className="text-base font-semibold text-gray-900">{t("Payment methods")}</h2>
      <ul className="divide-y divide-gray-100">
        {business.paymentMethods.map((m) => (
          <li key={m.id} className="flex items-center gap-3 py-2 text-sm text-gray-700">
            <span className={`mr-auto ${m.active ? "" : "opacity-50"}`}>
              <span className="font-medium text-gray-900">{m.name}</span>
              {m.isCash && ` · ${t("gives change")}`}
            </span>
            <Button variant="secondary" className="py-1" onClick={() => void change(() => api.updateMethod(m.id, { active: !m.active }))}>
              {m.active ? t("Deactivate") : t("Activate")}
            </Button>
            <Button
              variant="ghost"
              className="py-1"
              onClick={async () => {
                const sure = await confirmDialog({ title: m.name, message: t("Delete this payment method? Old memos keep its name."), confirmLabel: t("Delete"), cancelLabel: t("Cancel") });
                if (sure) await change(() => api.removeMethod(m.id));
              }}
            >
              {t("Delete")}
            </Button>
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="flex flex-wrap items-end gap-3">
        <TextField label={t("Add payment method")} required maxLength={30} value={name} onChange={(e) => setName(e.target.value)} />
        <label className="flex items-center gap-2 py-2 text-sm text-gray-700">
          <input type="checkbox" className="h-4 w-4 accent-violet-600" checked={isCash} onChange={(e) => setCash(e.target.checked)} />
          {t("Cash (gives change)")}
        </label>
        <Button type="submit">{t("Add")}</Button>
      </form>
      <p className="text-xs text-gray-500">{t("Payments are recorded only; no money is moved by this app.")}</p>
    </div>
  );
}
