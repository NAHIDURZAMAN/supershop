import { useCallback, useEffect, useState, type FormEvent } from "react";
import { BrowserRouter, Navigate, NavLink, useLocation } from "react-router-dom";
import { KeyRound, LogOut, Moon, Package, Receipt, Settings, ShoppingCart, Store, Sun } from "lucide-react";
import { api, type SetupStatus, type User } from "@/api";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { ConfirmHost } from "@/components/ui/ConfirmDialog";
import { TextField } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { Spinner } from "@/components/ui/Spinner";
import { BusinessProvider, useBusiness } from "@/lib/business";
import { errorMessage } from "@/lib/errors";
import { translator } from "@/lib/i18n";
import { ThemeProvider, useTheme } from "@/lib/theme";
import { CashierPage } from "@/pages/CashierPage";
import { ProductsPage } from "@/pages/ProductsPage";
import { SalesPage } from "@/pages/SalesPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { SetupPage } from "@/pages/SetupPage";

function Login({ brand, onDone }: { brand: SetupStatus["brand"]; onDone: (user: User) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const t = translator(brand?.language ?? "en");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      onDone(await api.login(username, password));
    } catch (err) {
      setError(errorMessage(err));
    }
  };
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-xl border border-gray-200 bg-white p-6 shadow-lg">
        <h1 className="flex items-center gap-2 text-xl font-semibold text-gray-900">
          {brand?.logoUrl ? <img src={brand.logoUrl} alt="" className="h-9 w-9 object-contain" /> : <Store className="h-6 w-6 text-violet-600" />}
          {brand?.name ?? "Supershop"}
        </h1>
        <Alert message={error} />
        <TextField label={t("Username")} autoFocus required autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />
        <TextField label={t("Password")} type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <Button type="submit" className="w-full">{t("Sign in")}</Button>
      </form>
    </div>
  );
}

function PasswordDialog({ onClose }: { onClose: () => void }) {
  const { t } = useBusiness();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.changePassword(current, next);
      setDone(true);
    } catch (err) {
      setError(errorMessage(err));
    }
  };
  return (
    <Modal open title={t("Change password")} onClose={onClose}>
      {done ? (
        <p className="text-sm text-gray-700">{t("Password changed.")}</p>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Alert message={error} />
          <TextField label={t("Current password")} type="password" required autoFocus autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
          <TextField label={t("New password")} type="password" required minLength={8} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
          <Button type="submit">{t("Save")}</Button>
        </form>
      )}
    </Modal>
  );
}

function Shell({ user, onSignOut }: { user: User; onSignOut: () => void }) {
  const { business, t } = useBusiness();
  const { pathname } = useLocation();
  const { resolved, toggle } = useTheme();
  const [changing, setChanging] = useState(false);
  const may = (p: User["permissions"][number]) => user.permissions.includes(p);
  const pages = [
    { path: "/cashier", label: "Cashier", icon: ShoppingCart, show: may("sales.create") },
    { path: "/sales", label: "Sales", icon: Receipt, show: may("sales.create") || may("sales.view_all") },
    { path: "/products", label: "Products", icon: Package, show: may("products.manage") },
    { path: "/settings", label: "Settings", icon: Settings, show: may("settings.manage") || may("users.manage") },
  ].filter((p) => p.show);
  const page = pages.find((p) => p.path === pathname)?.path;
  return (
    <>
      <header className="flex flex-wrap items-center gap-2 bg-violet-600 px-4 py-2.5 text-white">
        <span className="mr-4 flex items-center gap-2 text-lg font-semibold">
          {business.logoUrl ? <img src={business.logoUrl} alt="" className="h-7 w-7 rounded bg-[#fff] object-contain" /> : <Store className="h-5 w-5" />}
          {business.name}
        </span>
        <nav className="flex flex-wrap gap-1">
          {pages.map(({ path, label, icon: Icon }) => (
            <NavLink key={path} to={path} className={({ isActive }) => `flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium ${isActive ? "bg-[#fff] text-[#6d28d9]" : "hover:bg-[#ffffff22]"}`}>
              <Icon className="h-4 w-4" /> {t(label)}
            </NavLink>
          ))}
        </nav>
        <span className="ml-auto text-sm">{user.name}</span>
        <button onClick={() => setChanging(true)} aria-label={t("Change password")} title={t("Change password")} className="rounded-md p-1.5 hover:bg-[#ffffff22]">
          <KeyRound className="h-4 w-4" />
        </button>
        <button onClick={toggle} aria-label={t("Change theme")} title={t("Change theme")} className="rounded-md p-1.5 hover:bg-[#ffffff22]">
          {resolved === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
        <button onClick={onSignOut} className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm hover:bg-[#ffffff22]">
          <LogOut className="h-4 w-4" /> {t("Sign out")}
        </button>
      </header>
      <main className="mx-auto w-full max-w-[1800px] p-4 sm:p-6">
        {!page && pages[0] && <Navigate to={pages[0].path} replace />}
        {/* The counter stays in the page, so a half-made memo survives a look elsewhere. */}
        {may("sales.create") && (
          <div hidden={page !== "/cashier"}>
            <CashierPage active={page === "/cashier"} user={user} />
          </div>
        )}
        {page === "/sales" && <SalesPage user={user} />}
        {page === "/products" && <ProductsPage />}
        {page === "/settings" && <SettingsPage me={user} />}
      </main>
      {changing && <PasswordDialog onClose={() => setChanging(false)} />}
    </>
  );
}

export default function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [status, setStatus] = useState<SetupStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const start = useCallback(async () => {
    try {
      const setup = await api.setupStatus();
      setStatus(setup);
      setUser(setup.needed ? null : await api.me().catch(() => null));
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);
  useEffect(() => {
    void start();
    const out = () => setUser(null);
    window.addEventListener("signed-out", out);
    return () => window.removeEventListener("signed-out", out);
  }, [start]);
  const signedIn = (next: User) => {
    setStatus((s) => s && { ...s, needed: false });
    setUser(next);
  };
  return (
    <ThemeProvider>
      <BrowserRouter>
        {error ? (
          <div className="space-y-3 p-6">
            <Alert message={error} />
            <Button onClick={() => void start()}>Try again</Button>
          </div>
        ) : !status || user === undefined ? (
          <div className="flex justify-center py-20"><Spinner /></div>
        ) : status.needed ? (
          <SetupPage status={status} onDone={signedIn} />
        ) : user ? (
          <BusinessProvider key={user.id}>
            <Shell user={user} onSignOut={() => void api.logout().finally(() => { setUser(null); void start(); })} />
          </BusinessProvider>
        ) : (
          <Login brand={status.brand} onDone={signedIn} />
        )}
        <ConfirmHost />
      </BrowserRouter>
    </ThemeProvider>
  );
}
