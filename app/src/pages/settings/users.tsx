import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, PERMISSIONS, type Permission, type Role, type User } from "@/api";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/Field";
import { useBusiness } from "@/lib/business";
import { errorMessage } from "@/lib/errors";
import { CARD, type Run } from "../SettingsPage";

const PERMISSION_TEXT: Record<Permission, string> = {
  "sales.create": "Sell at the counter",
  "sales.discount": "Give discounts",
  "sales.view_all": "See everyone's sales, any date",
  "sales.price": "Change a price while selling",
  "sales.refund": "Take returns and give refunds",
  "inventory.manage": "Manage stock",
  "purchases.manage": "Manage purchases and suppliers",
  "customers.manage": "Manage customers and collect dues",
  "expenses.manage": "Record expenses",
  "reports.view": "See the dashboard and reports",
  "sales.void": "Void memos",
  "products.manage": "Manage products, prices and categories",
  "settings.manage": "Change business settings",
  "users.manage": "Manage users and roles",
};

/** Whether `me` may manage people of this role. The server enforces the same. */
const reaches = (me: User, role: Pick<Role, "isOwner" | "permissions">) => me.isOwner || (!role.isOwner && role.permissions.every((p) => me.permissions.includes(p)));

function useList<T>(read: () => Promise<T[]>) {
  const [list, setList] = useState<T[]>([]);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => read().then(setList, (err) => setError(errorMessage(err))), [read]);
  useEffect(() => void load(), [load]);
  return { list, error, load };
}

export function UsersTab({ me, run }: { me: User; run: Run }) {
  const { t, business, has } = useBusiness();
  const users = useList(api.users);
  const roles = useList(api.roles);
  const [form, setForm] = useState({ name: "", username: "", password: "", roleId: "" });
  const [passwords, setPasswords] = useState<Record<string, string>>({});
  const open = roles.list.filter((r) => reaches(me, r));
  const change = (action: () => Promise<unknown>) => run(async () => { await action(); await users.load(); });

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const roleId = form.roleId || (open.find((r) => r.name === "Cashier") ?? open[0])?.id;
    if (await change(() => api.createUser({ ...form, roleId }))) setForm({ name: "", username: "", password: "", roleId: "" });
  };

  return (
    <div className={CARD}>
      <Alert message={users.error ?? roles.error} />
      <ul className="divide-y divide-gray-100">
        {users.list.map((u) => {
          const mine = u.id === me.id;
          const manageable = !mine && reaches(me, { isOwner: u.isOwner, permissions: u.permissions });
          return (
            <li key={u.id} className="flex flex-wrap items-center gap-2 py-2 text-sm text-gray-700">
              <span className="mr-auto">
                <span className="font-medium text-gray-900">{u.name}</span> ({u.username}){!u.active && ` · ${t("disabled")}`}
              </span>
              {manageable ? (
                <>
                  <select aria-label={`${t("Role")} ${u.username}`} value={u.roleId} onChange={(e) => void change(() => api.updateUser(u.id, { roleId: e.target.value }))} className="rounded-md border border-gray-300 bg-surface px-2 py-1 text-sm">
                    {open.map((r) => <option key={r.id} value={r.id}>{t(r.name)}</option>)}
                  </select>
                  {has("branches") && (
                    <select aria-label={`${t("Branch")} ${u.username}`} value={u.branchId ?? ""} onChange={(e) => void change(() => api.updateUser(u.id, { branchId: e.target.value || null }))} className="rounded-md border border-gray-300 bg-surface px-2 py-1 text-sm">
                      <option value="">{t("All branches")}</option>
                      {business.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                  )}
                  <input type="password" autoComplete="new-password" aria-label={`${t("New password")} ${u.username}`} placeholder={t("New password")} value={passwords[u.id] ?? ""} onChange={(e) => setPasswords({ ...passwords, [u.id]: e.target.value })} className="w-36 rounded-md border border-gray-300 bg-surface px-2 py-1 text-sm" />
                  <Button variant="secondary" className="py-1" disabled={!passwords[u.id]} onClick={async () => { if (await change(() => api.updateUser(u.id, { password: passwords[u.id] }))) setPasswords({ ...passwords, [u.id]: "" }); }}>
                    {t("Set")}
                  </Button>
                  <Button variant="ghost" className="py-1" onClick={() => void change(() => api.updateUser(u.id, { active: !u.active }))}>
                    {u.active ? t("Disable") : t("Enable")}
                  </Button>
                </>
              ) : (
                <span className="text-gray-500">{t(u.role)}</span>
              )}
            </li>
          );
        })}
      </ul>
      <form onSubmit={add} className="space-y-3 border-t border-gray-200 pt-3">
        <h2 className="text-sm font-semibold text-gray-900">{t("Add a user")}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label={t("Name")} required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <TextField label={t("Username")} required autoComplete="off" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
          <TextField label={t("Password")} type="password" required minLength={8} autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          <SelectField label={t("Role")} value={form.roleId || open.find((r) => r.name === "Cashier")?.id || ""} onChange={(e) => setForm({ ...form, roleId: e.target.value })}>
            {open.map((r) => <option key={r.id} value={r.id}>{t(r.name)}</option>)}
          </SelectField>
        </div>
        <Button type="submit">{t("Add user")}</Button>
      </form>
    </div>
  );
}

function RoleForm({ role, me, onSave, onDelete }: { role: Role | null; me: User; onSave: (name: string, permissions: Permission[]) => Promise<boolean>; onDelete?: () => void }) {
  const { t } = useBusiness();
  const [name, setName] = useState(role?.name ?? "");
  const [permissions, setPermissions] = useState<Permission[]>(role?.permissions ?? ["sales.create"]);
  const locked = !!role && (role.isOwner || role.id === me.roleId || !reaches(me, role));
  return (
    <form
      className={CARD}
      onSubmit={async (e) => {
        e.preventDefault();
        if ((await onSave(name, permissions)) && !role) setName("");
      }}
    >
      <TextField label={role ? `${t("Role")} · ${t("Users")}: ${role.users}` : t("New role")} required maxLength={40} disabled={locked} value={name} onChange={(e) => setName(e.target.value)} />
      <div className="grid gap-2 sm:grid-cols-2">
        {PERMISSIONS.map((p) => (
          <label key={p} className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" className="h-4 w-4 accent-brand-600" disabled={locked || !me.permissions.includes(p)} checked={permissions.includes(p)} onChange={(e) => setPermissions(e.target.checked ? [...permissions, p] : permissions.filter((x) => x !== p))} />
            {t(PERMISSION_TEXT[p])}
          </label>
        ))}
      </div>
      {!locked && (
        <div className="flex gap-2">
          <Button type="submit">{role ? t("Save") : t("Add")}</Button>
          {onDelete && <Button type="button" variant="ghost" disabled={role!.users > 0} onClick={onDelete}>{t("Delete")}</Button>}
        </div>
      )}
    </form>
  );
}

export function RolesTab({ me, run }: { me: User; run: Run }) {
  const roles = useList(api.roles);
  const change = (action: () => Promise<unknown>) => run(async () => { await action(); await roles.load(); });
  return (
    <div className="space-y-4">
      <Alert message={roles.error} />
      {roles.list.map((r) => (
        <RoleForm key={r.id} role={r} me={me} onSave={(name, permissions) => change(() => api.updateRole(r.id, { name, permissions }))} onDelete={() => void change(() => api.removeRole(r.id))} />
      ))}
      <RoleForm role={null} me={me} onSave={(name, permissions) => change(() => api.createRole({ name, permissions }))} />
    </div>
  );
}
