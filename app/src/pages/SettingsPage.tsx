import { Download } from "lucide-react";
import { Badge, FormDialog, Section, Table } from "@/components/ui/kit";
import { TextField } from "@/components/ui/Field";
import { download } from "@/lib/csv";
import { useLoad } from "@/lib/hooks";
import { useState, type FormEvent } from "react";
import { api, type Branch, type Profile, type User } from "@/api";
import { Button } from "@/components/ui/Button";
import { useToasts, type ToastTone } from "@/components/ui/Toast";
import { useBusiness } from "@/lib/business";
import { errorMessage } from "@/lib/errors";
import { ModuleChoices, ProfileFields, ReceiptFields, RegionalFields, TaxFields } from "./settings/forms";
import { FieldsTab, PaymentsTab } from "./settings/lists";
import { RolesTab, UsersTab } from "./settings/users";

/** Runs a change and says how it went. */
export type Run = (action: () => Promise<unknown>, done?: string) => Promise<boolean>;
export const CARD = "space-y-4 rounded-lg border border-gray-200 bg-surface p-4 sm:p-5";

const TABS = [
  { id: "business", label: "Business", needs: "settings.manage" },
  { id: "region", label: "Region & tax", needs: "settings.manage" },
  { id: "modules", label: "Modules", needs: "settings.manage" },
  { id: "fields", label: "Product fields", needs: "settings.manage" },
  { id: "payments", label: "Payments & receipt", needs: "settings.manage" },
  { id: "users", label: "Users", needs: "users.manage" },
  { id: "roles", label: "Roles", needs: "users.manage" },
  { id: "data", label: "Data & activity", needs: "settings.manage" },
] as const;

const BRAND_COLORS = ["#4f46e5", "#7c3aed", "#2563eb", "#0f766e", "#15803d", "#c2410c", "#be123c", "#334155"];

function DataTab({ run }: { run: Run }) {
  const { t, date } = useBusiness();
  const { data, reload } = useLoad(() => api.audit(), []);
  const save = () =>
    run(async () => {
      download(`business-data-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(await api.exportData(), null, 1), "application/json");
      await reload();
    }, t("Downloaded"));
  return (
    <>
      <div className={CARD}>
        <p className="text-sm text-gray-600">{t("Download every record of this business as one file. Passwords are not included.")}</p>
        <Button onClick={() => void save()}><Download className="h-4 w-4" /> {t("Download data")}</Button>
      </div>
      <Section title={t("Activity log")}>
        <Table
          rows={data ?? []}
          empty={t("Nothing yet.")}
          columns={[
            { head: t("Date & time"), cell: (a) => <span className="whitespace-nowrap">{date(a.createdAt, true)}</span> },
            { head: t("User"), cell: (a) => a.userName },
            { head: t("Action"), cell: (a) => <Badge>{t(a.action)}</Badge> },
            { head: t("Detail"), cell: (a) => a.detail },
          ]}
        />
      </Section>
    </>
  );
}

function BranchesCard({ run }: { run: Run }) {
  const { business, reload, t } = useBusiness();
  const [editing, setEditing] = useState<{ branch: Branch | null } | null>(null);
  return (
    <Section title={t("Branches")} actions={<Button onClick={() => setEditing({ branch: null })}>{t("Add branch")}</Button>}>
      <Table
        rows={business.branches}
        empty={t("Nothing yet.")}
        columns={[
          { head: t("Name"), cell: (b) => <b className="text-gray-900">{b.name}</b> },
          { head: t("Address"), cell: (b) => [b.address, b.phone].filter(Boolean).join(" · ") || "—" },
          { head: t("Status"), cell: (b) => <Badge tone={b.active ? "green" : "gray"}>{b.active ? t("Active") : t("Inactive")}</Badge> },
          { head: "", num: true, cell: (b) => <Button variant="secondary" className="!py-1" onClick={() => setEditing({ branch: b })}>{t("Edit")}</Button> },
        ]}
      />
      {editing && (
        <FormDialog
          title={editing.branch ? editing.branch.name : t("Add branch")}
          fields={[
            { name: "name", label: t("Name"), required: true },
            { name: "phone", label: t("Phone") },
            { name: "address", label: t("Address"), wide: true },
            { name: "active", label: t("Status"), type: "select", options: [{ value: "yes", label: t("Active") }, { value: "no", label: t("Inactive") }] },
          ]}
          initial={editing.branch ? { ...editing.branch, active: editing.branch.active ? "yes" : "no" } : {}}
          onClose={() => setEditing(null)}
          onSubmit={async (v) => {
            await api.saveBranch(editing.branch?.id ?? null, { name: v.name, phone: v.phone, address: v.address, active: v.active === "yes" });
            await run(reload);
          }}
        />
      )}
    </Section>
  );
}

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
  const asked = new URLSearchParams(window.location.search).get("tab");
  const [tab, setTab] = useState<string>(tabs.find((x) => x.id === asked)?.id ?? tabs[0].id);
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
    <div className="mx-auto max-w-4xl space-y-4 p-3 sm:p-5">
      {toasts}
      <nav className="flex flex-wrap gap-1 border-b border-gray-200">
        {tabs.map((x) => (
          <button key={x.id} onClick={() => setTab(x.id)} aria-current={tab === x.id ? "page" : undefined} className={`border-b-2 px-3 py-2 text-sm font-medium ${tab === x.id ? "border-brand-600 text-brand-700" : "border-transparent text-gray-500 hover:text-gray-800"}`}>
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
          <ProfileForm run={run} keys={["brandColor"]}>
            {(value, patch) => (
              <div>
                <p className="mb-2 text-sm font-medium text-gray-700">{t("Brand colour")}</p>
                <div className="flex flex-wrap items-center gap-2">
                  {BRAND_COLORS.map((c) => (
                    <button key={c} type="button" aria-label={c} aria-pressed={value.brandColor === c} onClick={() => patch({ brandColor: c })} style={{ background: c }} className={`h-9 w-9 rounded-full ${value.brandColor === c ? "ring-2 ring-gray-900 ring-offset-2 ring-offset-surface" : ""}`} />
                  ))}
                  <input type="color" aria-label={t("Brand colour")} value={value.brandColor} onChange={(e) => patch({ brandColor: e.target.value })} className="h-9 w-12 cursor-pointer rounded border border-gray-300 bg-surface" />
                </div>
              </div>
            )}
          </ProfileForm>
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
        <ProfileForm run={run} keys={["modules", "allowNegativeStock", "loyaltyEarn", "loyaltyValue", "tables"]}>
          {(value, patch) => (
            <>
              <ModuleChoices value={value.modules} onChange={(modules) => patch({ modules })} t={t} />
              <label className="flex items-center gap-2.5 text-sm text-gray-700">
                <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={value.allowNegativeStock} onChange={(e) => patch({ allowNegativeStock: e.target.checked })} />
                {t("Allow selling when the counted stock has run out")}
              </label>
              {value.modules.includes("loyalty") && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField label={t("Points earned per 100 spent")} type="number" min={0} step="any" value={value.loyaltyEarn} onChange={(e) => patch({ loyaltyEarn: Number(e.target.value) })} />
                  <TextField label={t("Money one point is worth")} type="number" min={0} step="any" value={value.loyaltyValue} onChange={(e) => patch({ loyaltyValue: Number(e.target.value) })} />
                </div>
              )}
              {value.modules.includes("restaurant") && (
                <TextField label={t("Tables, separated by commas")} defaultValue={value.tables.join(", ")} onChange={(e) => patch({ tables: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} />
              )}
            </>
          )}
        </ProfileForm>
      )}
      {tab === "modules" && business.modules.includes("branches") && <BranchesCard run={run} />}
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
      {tab === "data" && <DataTab run={run} />}
    </div>
  );
}
