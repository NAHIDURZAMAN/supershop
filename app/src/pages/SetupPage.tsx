import { useState, type FormEvent } from "react";
import { Plus, Store, X } from "lucide-react";
import { api, type FieldType, type Module, type Profile, type SetupStatus, type Template, type User } from "@/api";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/Field";
import { errorMessage } from "@/lib/errors";
import { translator } from "@/lib/i18n";
import { ModuleChoices, ProfileFields, RegionalFields, ReceiptFields, TaxFields } from "./settings/forms";

export const DEFAULT_PROFILE: Profile = {
  name: "", type: "general", description: "", address: "", city: "", country: "Bangladesh", postalCode: "", phone: "", email: "", website: "",
  registrationNo: "", taxId: "", openingHours: "", currency: "BDT", currencySymbol: "৳", decimals: 2, language: "en", numberLocale: "en-IN",
  timeZone: "Asia/Dhaka", dateFormat: "dd MMM yyyy", hour12: true, units: ["piece"], modules: ["discounts", "customers", "inventory", "purchases", "expenses", "quotes", "shifts"], taxName: "VAT", taxRate: 0,
  taxInclusive: false, brandColor: "#4f46e5", allowNegativeStock: true, loyaltyEarn: 1, loyaltyValue: 1, tables: [], receiptTitle: "CASH MEMO", receiptFooter: "Thank you. Please come again.", receiptWidth: 80, receiptShowCashier: true,
};

const STEPS = ["Business", "Region", "Catalogue", "Modules", "Payments & receipt", "Owner account"];

/** A list of short names with add and remove. */
export function ChipList({ label, values, onChange, addLabel }: { label: string; values: string[]; onChange: (values: string[]) => void; addLabel: string }) {
  const [text, setText] = useState("");
  const add = () => {
    const value = text.trim();
    if (value && !values.some((v) => v.toLowerCase() === value.toLowerCase())) onChange([...values, value]);
    setText("");
  };
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-gray-700">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {values.map((v) => (
          <span key={v} className="inline-flex items-center gap-1 rounded-full border border-gray-300 py-1 pl-3 pr-1.5 text-sm text-gray-800">
            {v}
            <button type="button" aria-label={`× ${v}`} onClick={() => onChange(values.filter((x) => x !== v))} className="rounded-full p-0.5 text-gray-400 hover:text-red-600">
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        ))}
      </div>
      <div className="flex gap-2">
        <input
          value={text}
          maxLength={40}
          aria-label={addLabel}
          placeholder={addLabel}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          className="w-56 rounded-md border border-gray-300 bg-surface px-3 py-1.5 text-sm text-gray-900"
        />
        <Button type="button" variant="secondary" onClick={add} aria-label={addLabel}>
          <Plus className="h-4 w-4" />
        </Button>
      </div>
    </fieldset>
  );
}

/** First run: the business describes itself, and the app is shaped around it. */
export function SetupPage({ status, onDone }: { status: SetupStatus; onDone: (user: User) => void }) {
  const [step, setStep] = useState(0);
  const [profile, setProfile] = useState(DEFAULT_PROFILE);
  const [categories, setCategories] = useState<string[]>(["General"]);
  const [fields, setFields] = useState<{ label: string; type: FieldType; options: string[] }[]>([]);
  const [methods, setMethods] = useState(["Cash", "bKash", "Nagad", "Card"]);
  const [logo, setLogo] = useState<File | null>(null);
  const [owner, setOwner] = useState({ name: "", username: "admin", password: "", again: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const t = translator(profile.language);
  const patch = (p: Partial<Profile>) => setProfile((old) => ({ ...old, ...p }));

  /** A business type fills in suggestions; all of them stay editable. */
  const applyTemplate = (template: Template) => {
    patch({ type: template.id, units: template.units, modules: template.modules as Module[] });
    setCategories(template.categories);
    setFields(template.fields.map((f) => ({ ...f, options: f.options ?? [] })));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (step === 0 && !profile.name.trim()) return setError(t("Enter the business name."));
    if (step < STEPS.length - 1) return setStep(step + 1);
    if (owner.password.length < 8) return setError(t("The password needs at least 8 characters."));
    if (owner.password !== owner.again) return setError(t("The passwords don't match."));
    setBusy(true);
    try {
      const user = await api.setup({
        business: profile,
        categories,
        fields,
        paymentMethods: methods.map((name) => ({ name, isCash: name.toLowerCase() === "cash" || name === methods[0] })),
        owner: { name: owner.name, username: owner.username, password: owner.password },
      });
      // The logo needs the new session; if it fails it can be added again in Settings.
      if (logo) await api.uploadLogo(logo).catch(() => undefined);
      onDone(user);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl p-4 sm:py-10">
      <h1 className="mb-1 flex items-center gap-2 text-2xl font-semibold text-gray-900">
        <Store className="h-7 w-7 text-brand-600" /> {t("Set up your business")}
      </h1>
      <ol className="mb-4 flex flex-wrap gap-2 text-xs">
        {STEPS.map((s, i) => (
          <li key={s}>
            <button type="button" disabled={i > step} onClick={() => setStep(i)} aria-current={i === step ? "step" : undefined} className={`rounded-full px-3 py-1 ${i === step ? "bg-brand-600 text-white" : i < step ? "bg-brand-100 text-brand-700" : "bg-gray-100 text-gray-500"}`}>
              {i + 1}. {t(s)}
            </button>
          </li>
        ))}
      </ol>
      <form onSubmit={submit} noValidate className="space-y-4 rounded-xl border border-gray-200 bg-surface p-5 shadow-sm">
        <Alert message={error} />
        {step === 0 && (
          <>
            <SelectField label={t("Business type")} value={profile.type} onChange={(e) => applyTemplate(status.templates.find((x) => x.id === e.target.value)!)}>
              {status.templates.map((x) => (
                <option key={x.id} value={x.id}>
                  {t(x.name)}
                </option>
              ))}
            </SelectField>
            <ProfileFields value={profile} onChange={patch} t={t} />
            <label className="block text-sm font-medium text-gray-700">
              {t("Logo (optional)")}
              <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => setLogo(e.target.files?.[0] ?? null)} className="mt-1 block text-sm font-normal text-gray-600" />
            </label>
          </>
        )}
        {step === 1 && <RegionalFields value={profile} onChange={patch} t={t} />}
        {step === 2 && (
          <>
            <ChipList label={t("Product categories")} addLabel={t("Add category")} values={categories} onChange={setCategories} />
            <ChipList label={t("Units")} addLabel={t("Add unit")} values={profile.units} onChange={(units) => patch({ units })} />
            <ChipList
              label={t("Extra product fields")}
              addLabel={t("Add text field")}
              values={fields.map((f) => f.label)}
              onChange={(labels) => setFields(labels.map((label) => fields.find((f) => f.label === label) ?? { label, type: "text", options: [] }))}
            />
            <p className="text-xs text-gray-500">{t("Number, date and choice fields can be added later in Settings.")}</p>
          </>
        )}
        {step === 3 && <ModuleChoices value={profile.modules} onChange={(modules) => patch({ modules })} t={t} />}
        {step === 4 && (
          <>
            <ChipList label={t("Payment methods (the first one takes cash)")} addLabel={t("Add payment method")} values={methods} onChange={setMethods} />
            {profile.modules.includes("tax") && <TaxFields value={profile} onChange={patch} t={t} />}
            <ReceiptFields value={profile} onChange={patch} t={t} />
          </>
        )}
        {step === 5 && (
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label={t("Your name")} maxLength={80} value={owner.name} onChange={(e) => setOwner({ ...owner, name: e.target.value })} />
            <TextField label={t("Username")} autoComplete="username" maxLength={30} value={owner.username} onChange={(e) => setOwner({ ...owner, username: e.target.value })} />
            <TextField label={t("Password")} type="password" autoComplete="new-password" value={owner.password} onChange={(e) => setOwner({ ...owner, password: e.target.value })} />
            <TextField label={t("Password again")} type="password" autoComplete="new-password" value={owner.again} onChange={(e) => setOwner({ ...owner, again: e.target.value })} />
          </div>
        )}
        <div className="flex justify-between">
          <Button type="button" variant="secondary" disabled={step === 0} onClick={() => setStep(step - 1)}>
            {t("Back")}
          </Button>
          <Button type="submit" disabled={busy}>
            {step < STEPS.length - 1 ? t("Next") : busy ? t("Saving…") : t("Finish setup")}
          </Button>
        </div>
      </form>
    </div>
  );
}
