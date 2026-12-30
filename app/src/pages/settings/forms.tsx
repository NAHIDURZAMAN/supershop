/** Groups of settings, used by both the setup wizard and the Settings page. */
import type { Module, Profile } from "@/api";
import { SelectField, TextAreaField, TextField } from "@/components/ui/Field";
import type { Translate } from "@/lib/i18n";

interface Props {
  value: Profile;
  onChange: (patch: Partial<Profile>) => void;
  t: Translate;
}

const input = ({ value, onChange }: Props, key: keyof Profile) => ({
  value: value[key] as string,
  onChange: (e: { target: { value: string } }) => onChange({ [key]: e.target.value }),
});

export function ProfileFields(p: Props) {
  const { t } = p;
  return (
    <div className="space-y-4">
      <TextField label={t("Business name")} maxLength={200} {...input(p, "name")} />
      <TextAreaField label={t("Description")} maxLength={1000} {...input(p, "description")} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={t("Address")} maxLength={200} {...input(p, "address")} />
        <TextField label={t("City")} maxLength={80} {...input(p, "city")} />
        <TextField label={t("Country")} maxLength={80} {...input(p, "country")} />
        <TextField label={t("Postal code")} maxLength={20} {...input(p, "postalCode")} />
        <TextField label={t("Phone")} type="tel" maxLength={60} {...input(p, "phone")} />
        <TextField label={t("Email")} type="email" maxLength={200} {...input(p, "email")} />
        <TextField label={t("Website")} maxLength={200} {...input(p, "website")} />
        <TextField label={t("Opening hours")} maxLength={200} {...input(p, "openingHours")} />
        <TextField label={t("Registration number")} maxLength={80} {...input(p, "registrationNo")} />
        <TextField label={t("Tax ID")} maxLength={80} {...input(p, "taxId")} />
      </div>
    </div>
  );
}

/** Starting values only: each one can be changed on its own. */
const REGIONS: Record<string, Partial<Profile>> = {
  Bangladesh: { currency: "BDT", currencySymbol: "৳", decimals: 2, numberLocale: "en-IN", timeZone: "Asia/Dhaka", taxName: "VAT", dateFormat: "dd MMM yyyy" },
  India: { currency: "INR", currencySymbol: "₹", decimals: 2, numberLocale: "en-IN", timeZone: "Asia/Kolkata", taxName: "GST", dateFormat: "dd/MM/yyyy" },
  "United States": { currency: "USD", currencySymbol: "$", decimals: 2, numberLocale: "en-US", timeZone: "America/New_York", taxName: "Sales tax", dateFormat: "MM/dd/yyyy" },
  "United Kingdom": { currency: "GBP", currencySymbol: "£", decimals: 2, numberLocale: "en-US", timeZone: "Europe/London", taxName: "VAT", dateFormat: "dd/MM/yyyy" },
  Germany: { currency: "EUR", currencySymbol: "€", decimals: 2, numberLocale: "de-DE", timeZone: "Europe/Berlin", taxName: "VAT", dateFormat: "dd/MM/yyyy" },
  "United Arab Emirates": { currency: "AED", currencySymbol: "AED ", decimals: 2, numberLocale: "en-US", timeZone: "Asia/Dubai", taxName: "VAT", dateFormat: "dd/MM/yyyy" },
  Kuwait: { currency: "KWD", currencySymbol: "KD ", decimals: 3, numberLocale: "en-US", timeZone: "Asia/Kuwait", taxName: "VAT", dateFormat: "dd/MM/yyyy" },
};

export function RegionalFields(p: Props & { lockMoney?: boolean }) {
  const { value, onChange, t, lockMoney } = p;
  const zones = Intl.supportedValuesOf("timeZone");
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <SelectField
        label={t("Fill in the defaults of")}
        value=""
        onChange={(e) => {
          const { currency, currencySymbol, decimals, ...rest } = REGIONS[e.target.value];
          onChange({ country: e.target.value, ...rest, ...(lockMoney ? {} : { currency, currencySymbol, decimals }) });
        }}
      >
        <option value="">—</option>
        {Object.keys(REGIONS).map((r) => (
          <option key={r}>{r}</option>
        ))}
      </SelectField>
      <SelectField label={t("Language")} value={value.language} onChange={(e) => onChange({ language: e.target.value as Profile["language"] })}>
        <option value="en">English</option>
        <option value="bn">{"\u09ac\u09be\u0982\u09b2\u09be"}</option>
      </SelectField>
      <TextField label={t("Currency code")} maxLength={3} disabled={lockMoney} {...input(p, "currency")} />
      <TextField label={t("Currency symbol")} maxLength={6} {...input(p, "currencySymbol")} />
      <SelectField label={t("Decimal places")} value={value.decimals} disabled={lockMoney} onChange={(e) => onChange({ decimals: Number(e.target.value) })}>
        {[0, 2, 3].map((d) => (
          <option key={d}>{d}</option>
        ))}
      </SelectField>
      <SelectField label={t("Number format")} {...input(p, "numberLocale")}>
        <option value="en-IN">12,34,567.89</option>
        <option value="en-US">1,234,567.89</option>
        <option value="de-DE">1.234.567,89</option>
        <option value="fr-FR">1 234 567,89</option>
        <option value="bn-BD">{t("Bangla digits")}</option>
        <option value="ar-EG">{t("Arabic digits")}</option>
      </SelectField>
      <SelectField label={t("Time zone")} {...input(p, "timeZone")}>
        {(zones.includes(value.timeZone) ? zones : [value.timeZone, ...zones]).map((z) => (
          <option key={z}>{z}</option>
        ))}
      </SelectField>
      <SelectField label={t("Date format")} {...input(p, "dateFormat")}>
        {["dd MMM yyyy", "dd/MM/yyyy", "MM/dd/yyyy", "yyyy-MM-dd"].map((f) => (
          <option key={f}>{f}</option>
        ))}
      </SelectField>
      <SelectField label={t("Time format")} value={value.hour12 ? "12" : "24"} onChange={(e) => onChange({ hour12: e.target.value === "12" })}>
        <option value="12">{t("12-hour")}</option>
        <option value="24">{t("24-hour")}</option>
      </SelectField>
    </div>
  );
}

const MODULE_TEXT: Record<Module, [string, string]> = {
  discounts: ["Discounts", "Give a discount on a memo"],
  tax: ["Tax / VAT", "Add tax to sales, or show the tax inside prices"],
  customers: ["Customers", "Customer records, history, dues and collections"],
  inventory: ["Inventory", "Count stock, adjust it and see low stock"],
  purchases: ["Purchases", "Suppliers, purchase orders and goods received"],
  expenses: ["Expenses", "Record what the business spends"],
  quotes: ["Hold and quotations", "Put a memo aside, or give a price offer"],
  shifts: ["Cash drawer", "Open and close cashier shifts and check the cash"],
  loyalty: ["Loyalty points", "Customers earn points and spend them"],
  batches: ["Batches and expiry", "Batch numbers and expiry dates, oldest sold first"],
  serials: ["Serial numbers and warranty", "Record each serial number sold and its warranty"],
  prescriptions: ["Prescriptions", "Ask for prescription details before selling marked medicines"],
  restaurant: ["Restaurant", "Tables and kitchen orders"],
  branches: ["Branches", "Several shops, each with its own stock and sales"],
};

export function ModuleChoices({ value, onChange, t }: { value: Module[]; onChange: (modules: Module[]) => void; t: Translate }) {
  return (
    <fieldset className="space-y-3">
      <legend className="mb-2 text-sm text-gray-600">{t("Sales, products and users are always on. Switch on what else you need.")}</legend>
      {(Object.keys(MODULE_TEXT) as Module[]).map((m) => (
        <label key={m} className="flex gap-3 rounded-lg border border-gray-200 p-3 text-sm">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand-600" checked={value.includes(m)} onChange={(e) => onChange(e.target.checked ? [...value, m] : value.filter((x) => x !== m))} />
          <span>
            <span className="block font-medium text-gray-900">{t(MODULE_TEXT[m][0])}</span>
            <span className="text-gray-500">{t(MODULE_TEXT[m][1])}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

export function TaxFields({ value, onChange, t }: Props) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <TextField label={t("Tax name")} maxLength={20} value={value.taxName} onChange={(e) => onChange({ taxName: e.target.value })} />
      <TextField label={t("Tax rate (%)")} type="number" min={0} max={100} step="any" value={value.taxRate} onChange={(e) => onChange({ taxRate: Number(e.target.value) })} />
      <SelectField label={t("Prices")} value={value.taxInclusive ? "in" : "ex"} onChange={(e) => onChange({ taxInclusive: e.target.value === "in" })}>
        <option value="ex">{t("Tax is added on top")}</option>
        <option value="in">{t("Tax is included")}</option>
      </SelectField>
    </div>
  );
}

export function ReceiptFields(p: Props) {
  const { value, onChange, t } = p;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <SelectField label={t("Paper / printer")} value={value.receiptWidth} onChange={(e) => onChange({ receiptWidth: Number(e.target.value) })}>
        <option value={80}>{t("80 mm thermal")}</option>
        <option value={58}>{t("58 mm thermal")}</option>
        <option value={210}>{t("A4 printer")}</option>
      </SelectField>
      <TextField label={t("Memo title")} maxLength={40} {...input(p, "receiptTitle")} />
      <TextField label={t("Line at the bottom")} maxLength={200} {...input(p, "receiptFooter")} />
      <label className="flex items-center gap-2 self-end py-2 text-sm text-gray-700">
        <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={value.receiptShowCashier} onChange={(e) => onChange({ receiptShowCashier: e.target.checked })} />
        {t("Print the cashier's name")}
      </label>
    </div>
  );
}
