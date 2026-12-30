import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, type Shop, type User } from "@/api";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/Field";
import { useToasts } from "@/components/ui/Toast";
import { errorMessage } from "@/lib/errors";

const CARD = "space-y-3 rounded-lg border border-gray-200 bg-white p-4";
const EMPTY = { username: "", name: "", password: "", role: "CASHIER" as User["role"] };

/** Admins: what the memo says about the shop, and who can sign in. */
export function SettingsPage({ me }: { me: User }) {
  const [shop, setShop] = useState<Shop | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [form, setForm] = useState(EMPTY);
  const [passwords, setPasswords] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const { toasts, push } = useToasts();

  const load = useCallback(async () => {
    try {
      const [details, list] = await Promise.all([api.shop(), api.users()]);
      setShop(details);
      setUsers(list);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);
  useEffect(() => void load(), [load]);

  const run = async (action: () => Promise<unknown>, done: string) => {
    try {
      await action();
      push(done, "success");
      await load();
      return true;
    } catch (err) {
      push(errorMessage(err));
      return false;
    }
  };

  const addUser = async (e: FormEvent) => {
    e.preventDefault();
    if (await run(() => api.createUser(form), "User added")) setForm(EMPTY);
  };

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {toasts}
      <Alert message={error} />
      {shop && (
        <form
          className={CARD}
          onSubmit={(e) => {
            e.preventDefault();
            const { name, address, phone, footer } = shop;
            void run(() => api.saveShop({ name, address, phone, footer }), "Saved");
          }}
        >
          <h2 className="text-base font-semibold text-gray-900">Shop details on the memo</h2>
          <TextField label="Shop name" required maxLength={200} value={shop.name} onChange={(e) => setShop({ ...shop, name: e.target.value })} />
          <TextField label="Address" maxLength={200} value={shop.address} onChange={(e) => setShop({ ...shop, address: e.target.value })} />
          <TextField label="Phone" maxLength={200} value={shop.phone} onChange={(e) => setShop({ ...shop, phone: e.target.value })} />
          <TextField label="Line at the bottom" maxLength={200} value={shop.footer} onChange={(e) => setShop({ ...shop, footer: e.target.value })} />
          <Button type="submit">Save</Button>
        </form>
      )}
      <div className={CARD}>
        <h2 className="text-base font-semibold text-gray-900">Users</h2>
        <ul className="divide-y divide-gray-100">
          {users.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center gap-2 py-2 text-sm text-gray-700">
              <span className="mr-auto">
                <span className="font-medium text-gray-900">{u.name}</span> ({u.username}) · {u.role === "ADMIN" ? "Admin" : "Cashier"}
                {!u.active && " · disabled"}
              </span>
              <input
                type="password"
                autoComplete="new-password"
                aria-label={`New password for ${u.username}`}
                placeholder="New password"
                value={passwords[u.id] ?? ""}
                onChange={(e) => setPasswords({ ...passwords, [u.id]: e.target.value })}
                className="w-36 rounded-md border border-gray-300 bg-white px-2 py-1 text-sm"
              />
              <Button
                variant="secondary"
                className="py-1"
                disabled={!passwords[u.id]}
                onClick={async () => {
                  if (await run(() => api.updateUser(u.id, { password: passwords[u.id] }), "Password changed")) setPasswords({ ...passwords, [u.id]: "" });
                }}
              >
                Set
              </Button>
              {u.id !== me.id && (
                <Button variant="ghost" className="py-1" onClick={() => void run(() => api.updateUser(u.id, { active: !u.active }), u.active ? "Disabled" : "Enabled")}>
                  {u.active ? "Disable" : "Enable"}
                </Button>
              )}
            </li>
          ))}
        </ul>
        <form onSubmit={addUser} className="space-y-3 border-t border-gray-200 pt-3">
          <h3 className="text-sm font-semibold text-gray-900">Add a user</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label="Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <TextField label="Username" required autoComplete="off" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
            <TextField label="Password" type="password" required minLength={8} autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            <SelectField label="Role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as User["role"] })}>
              <option value="CASHIER">Cashier</option>
              <option value="ADMIN">Admin</option>
            </SelectField>
          </div>
          <Button type="submit">Add user</Button>
        </form>
      </div>
    </div>
  );
}
