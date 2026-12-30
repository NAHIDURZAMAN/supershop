import { useState, type FormEvent } from "react";
import { api, type Profile, type User } from "@/api";
import { Button } from "@/components/ui/Button";
import { useToasts, type ToastTone } from "@/components/ui/Toast";
import { useBusiness } from "@/lib/business";
import { errorMessage } from "@/lib/errors";
import { ModuleChoices, ProfileFields, ReceiptFields, RegionalFields, TaxFields } from "./settings/forms";
import { FieldsTab, PaymentsTab } from "./settings/lists";
import { RolesTab, UsersTab } from "./settings/users";

/** Runs a change and says how it went. */
export type Run = (action: () => Promise<unknown>, done?: string) => Promise<boolean>;
export const CARD = "space-y-4 rounded-lg border border-gray-200 bg-white p-4 sm:p-5";

const TABS = [
  { id: "business", label: "Business", needs: "settings.manage" },
  { id: "region", label: "Region & tax", needs: "settings.manage" },
  { id: "modules", label: "Modules", needs: "settings.manage" },
  { id: "fields", label: "Product fields", needs: "settings.manage" },
  { id: "payments", label: "Payments & receipt", needs: "settings.manage" },
  { id: "users", label: "Users", needs: "users.manage" },
  { id: "roles", label: "Roles", needs: "users.manage" },
] as const;

/** The part of the business profile a tab edits, with its own Save button. */
function ProfileForm({ keys, run, children }: { keys: (keyof Profile)[]; run: Run; children: (value: Profile, patch: (p: Partial<Profile>) => void) => React.ReactNode }) {
  const { business, reload, t } = useBusiness();
  const [changes, setChanges] = useState<Partial<Profile>>({});
  const value = { ...business, ...changes };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const patch = Object.fromEntries(keys.filter((k) => k in changes).map((k) => [k, changes[k]]));
    if (await run(async () => { await api.saveBusiness(patch); await reload(); })) setChanges({});
  };
  return (
    <form onSubmit={save} className={CARD}>
      {children(value, (p) => setChanges((c) => ({ ...c, ...p })))}
      <Button type="submit" disabled={Object.keys(changes).length === 0}>{t("Save")}</Button>
    </form>
  );
}

export function SettingsPage({ me }: { me: User }) {
  const { business, reload, t } = useBusiness();
  const { toasts, push } = useToasts();
  const tabs = TABS.filter((x) => me.permissions.includes(x.needs));
  const [tab, setTab] = useState<string>(tabs[0].id);
  const run: Run = async (action, done = t("Saved")) => {
    try {
      await action();
      push(done, "success" as ToastTone);
      return true;
    } catch (err) {
      push(errorMessage(err));
      return false;
    }
  };
  const logo = (action: () => Promise<unknown>) => run(async () => { await action(); await reload(); });

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      {toasts}
      <nav className="flex flex-wrap gap-1 border-b border-gray-200">
        {tabs.map((x) => (
          <button key={x.id} onClick={() => setTab(x.id)} aria-current={tab === x.id ? "page" : undefined} className={`border-b-2 px-3 py-2 text-sm font-medium ${tab === x.id ? "border-violet-600 text-violet-700" : "border-transparent text-gray-500 hover:text-gray-800"}`}>
            {t(x.label)}
          </button>
        ))}
      </nav>
      {tab === "business" && (
        <>
          <div className={`${CARD} flex flex-wrap items-center gap-3 !space-y-0`}>
            {business.logoUrl && <img src={business.logoUrl} alt="" className="h-14 w-14 object-contain" />}
            <label className="text-sm font-medium text-gray-700">
              {t("Logo")}
              <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="mt-1 block text-sm font-normal text-gray-600" onChange={(e) => { const file = e.target.files?.[0]; if (file) void logo(() => api.uploadLogo(file)); e.target.value = ""; }} />
            </label>
            {business.logoUrl && <Button variant="ghost" onClick={() => void logo(api.removeLogo)}>{t("Remove")}</Button>}
          </div>
          <ProfileForm run={run} keys={["name", "description", "address", "city", "country", "postalCode", "phone", "email", "website", "registrationNo", "taxId", "openingHours"]}>
            {(value, patch) => <ProfileFields value={value} onChange={patch} t={t} />}
          </ProfileForm>
        </>
      )}
      {tab === "region" && (
        <ProfileForm run={run} keys={["country", "language", "currency", "currencySymbol", "decimals", "numberLocale", "timeZone", "dateFormat", "hour12", "taxName", "taxRate", "taxInclusive"]}>
          {(value, patch) => (
            <>
              <RegionalFields value={value} onChange={patch} t={t} lockMoney={business.hasSales} />
              {business.hasSales && <p className="text-xs text-gray-500">{t("The currency and its decimals are fixed once sales exist.")}</p>}
              {value.modules.includes("tax") ? <TaxFields value={value} onChange={patch} t={t} /> : <p className="text-sm text-gray-500">{t("Switch on Tax / VAT under Modules to set a rate.")}</p>}
            </>
          )}
        </ProfileForm>
      )}
      {tab === "modules" && (
        <ProfileForm run={run} keys={["modules"]}>
          {(value, patch) => <ModuleChoices value={value.modules} onChange={(modules) => patch({ modules })} t={t} />}
        </ProfileForm>
      )}
      {tab === "fields" && <FieldsTab run={run} />}
      {tab === "payments" && (
        <>
          <PaymentsTab run={run} />
          <ProfileForm run={run} keys={["receiptWidth", "receiptTitle", "receiptFooter", "receiptShowCashier"]}>
            {(value, patch) => <ReceiptFields value={value} onChange={patch} t={t} />}
          </ProfileForm>
        </>
      )}
      {tab === "users" && <UsersTab me={me} run={run} />}
      {tab === "roles" && <RolesTab me={me} run={run} />}
    </div>
  );
}
