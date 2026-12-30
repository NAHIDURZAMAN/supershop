import { Pencil, Plus, QrCode, Wallet, Trash2 } from "lucide-react";
import type { PaymentMethod } from "@/api";
import { Modal } from "@/components/ui/Modal";
import { Alert } from "@/components/ui/Alert";
import { hasPayCode, QrImage } from "@/features/PayCode";
import { errorMessage } from "@/lib/errors";
import { useMemo, useState, type FormEvent } from "react";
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
  const [editing, setEditing] = useState<{ method: PaymentMethod | null } | null>(null);
  const change = (action: () => Promise<unknown>) => run(async () => { await action(); await reload(); });
  const remove = async (m: PaymentMethod) => {
    const sure = await confirmDialog({ title: m.name, message: t("Delete this payment method? Old memos keep its name."), confirmLabel: t("Delete"), cancelLabel: t("Cancel") });
    if (sure) await change(() => api.removeMethod(m.id));
  };
  return (
    <div className={CARD}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-gray-900">{t("Payment methods")}</h2>
        <Button onClick={() => setEditing({ method: null })}><Plus className="h-4 w-4" /> {t("Add payment method")}</Button>
      </div>
      <ul className="space-y-2">
        {business.paymentMethods.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-gray-200 p-3 text-sm">
            {hasPayCode(m) ? <QrImage method={m} className="h-14 w-14 rounded-lg border border-gray-200" /> : <span className="flex h-14 w-14 items-center justify-center rounded-lg bg-gray-100 text-gray-400"><Wallet className="h-6 w-6" /></span>}
            <span className={`mr-auto ${m.active ? "" : "opacity-50"}`}>
              <span className="block font-semibold text-gray-900">{m.name}</span>
              <span className="text-gray-500">{[m.accountNo, m.accountName, m.isCash && t("gives change")].filter(Boolean).join(" · ") || t("No number added")}</span>
            </span>
            <Button variant="secondary" onClick={() => setEditing({ method: m })}><Pencil className="h-4 w-4" /> {t("Number & QR")}</Button>
            <Button variant="secondary" onClick={() => void change(() => api.updateMethod(m.id, { active: !m.active }))}>{m.active ? t("Deactivate") : t("Activate")}</Button>
            <Button variant="ghost" aria-label={`${t("Delete")} ${m.name}`} onClick={() => void remove(m)}><Trash2 className="h-4 w-4" /></Button>
          </li>
        ))}
      </ul>
      <p className="text-xs text-gray-500">{t("Payments are recorded only; no money is moved by this app.")}</p>
      {editing && <MethodDialog method={editing.method} onClose={() => { setEditing(null); void reload(); }} />}
    </div>
  );
}

function MethodDialog({ method, onClose }: { method: PaymentMethod | null; onClose: () => void }) {
  const { t } = useBusiness();
  const [value, setValue] = useState({ name: method?.name ?? "", accountNo: method?.accountNo ?? "", accountName: method?.accountName ?? "", instructions: method?.instructions ?? "", isCash: method?.isCash ?? false, showOnReceipt: method?.showOnReceipt ?? false });
  const [file, setFile] = useState<File | null>(null);
  const [qrUrl, setQrUrl] = useState(method?.qrUrl ?? null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  const set = (patch: Partial<typeof value>) => setValue((v) => ({ ...v, ...patch }));
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      let id = method?.id;
      if (id) await api.updateMethod(id, value);
      else id = ((await api.addMethod(value)) as PaymentMethod).id;
      if (file) await api.uploadQr(id, file);
      else if (method?.qrUrl && !qrUrl) await api.removeQr(id);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };
  const shown = { ...value, id: "", active: true, qrUrl: preview ?? qrUrl };
  return (
    <Modal open title={method ? method.name : t("Add payment method")} onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        <Alert message={error} />
        <TextField label={t("Name (bKash, Nagad, bank…)")} required maxLength={30} value={value.name} onChange={(e) => set({ name: e.target.value })} />
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label={t("Account / phone number")} maxLength={60} value={value.accountNo} onChange={(e) => set({ accountNo: e.target.value })} />
          <TextField label={t("Account holder")} maxLength={80} value={value.accountName} onChange={(e) => set({ accountName: e.target.value })} />
        </div>
        <TextField label={t("Instructions for the customer")} maxLength={200} value={value.instructions} onChange={(e) => set({ instructions: e.target.value })} />
        <div className="flex items-center gap-4 rounded-xl bg-gray-50 p-3">
          {hasPayCode(shown) ? <QrImage method={shown} className="h-28 w-28 rounded-lg border border-gray-200 p-1" /> : <QrCode className="h-16 w-16 text-gray-300" />}
          <div className="space-y-2 text-sm">
            <label className="block font-medium text-gray-700">
              {t("Your QR code picture")}
              <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="mt-1 block w-full text-xs font-normal" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </label>
            {(file || qrUrl) && <button type="button" className="text-xs font-semibold text-[#dc2626]" onClick={() => { setFile(null); setQrUrl(null); }}>{t("Remove picture")}</button>}
            <p className="text-xs text-gray-500">{t("Upload the QR from your bKash, Nagad or bank app. Without one, the QR only holds the number.")}</p>
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={value.showOnReceipt} onChange={(e) => set({ showOnReceipt: e.target.checked })} />
          {t("Print this number on the memo")}
        </label>
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={value.isCash} onChange={(e) => set({ isCash: e.target.checked })} />
          {t("Cash (gives change)")}
        </label>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>{t("Cancel")}</Button>
          <Button type="submit" disabled={busy}>{t("Save")}</Button>
        </div>
      </form>
    </Modal>
  );
}
