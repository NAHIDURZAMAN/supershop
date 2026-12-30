import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { BrowserRouter, Navigate, useLocation, useNavigate } from "react-router-dom";
import { Store } from "lucide-react";
import { api, type Held, type SetupStatus, type User } from "@/api";
import { Layout, usePages } from "@/components/Layout";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { ConfirmHost } from "@/components/ui/ConfirmDialog";
import { TextField } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { Spinner } from "@/components/ui/Spinner";
import { applyBrand } from "@/lib/brand";
import { BusinessProvider, useBusiness } from "@/lib/business";
import { errorMessage } from "@/lib/errors";
import { translator } from "@/lib/i18n";
import { ThemeProvider } from "@/lib/theme";
import { CounterPage } from "@/pages/CounterPage";
import { CustomersPage } from "@/pages/CustomersPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { DrawerPage } from "@/pages/DrawerPage";
import { ExpensesPage } from "@/pages/ExpensesPage";
import { HeldPage } from "@/pages/HeldPage";
import { KitchenPage } from "@/pages/KitchenPage";
import { PayCodesPage } from "@/pages/PayCodesPage";
import { InventoryPage } from "@/pages/InventoryPage";
import { ProductsPage } from "@/pages/ProductsPage";
import { PurchasesPage } from "@/pages/PurchasesPage";
import { ReportsPage } from "@/pages/ReportsPage";
import { SalesPage } from "@/pages/SalesPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { SetupPage } from "@/pages/SetupPage";

function Login({ brand, onDone }: { brand: SetupStatus["brand"]; onDone: (user: User) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const t = translator(brand?.language ?? "en");
  useEffect(() => {
    if (brand) applyBrand(brand.brandColor, document.documentElement.dataset.theme === "dark");
  }, [brand]);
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
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-xl border border-gray-200 bg-surface p-6 shadow-lg">
        <h1 className="flex items-center gap-2 text-xl font-semibold text-gray-900">
          {brand?.logoUrl ? <img src={brand.logoUrl} alt="" className="h-9 w-9 object-contain" /> : <Store className="h-6 w-6 text-brand-600" />}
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
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [changing, setChanging] = useState(false);
  const [resume, setResume] = useState<Held | null>(null);
  const resumed = useCallback(() => setResume(null), []);
  const pages = usePages(user);
  const page = pages.find((p) => p.path === pathname)?.path;
  const views: Record<string, () => ReactNode> = {
    "/dashboard": () => <DashboardPage />,
    "/pay-codes": () => <PayCodesPage user={user} />,
    "/kitchen": () => <KitchenPage />,
    "/sales": () => <SalesPage user={user} />,
    "/held": () => <HeldPage user={user} onResume={(held) => { setResume(held); navigate("/counter"); }} />,
    "/customers": () => <CustomersPage />,
    "/products": () => <ProductsPage />,
    "/inventory": () => <InventoryPage />,
    "/purchases": () => <PurchasesPage />,
    "/expenses": () => <ExpensesPage />,
    "/drawer": () => <DrawerPage />,
    "/reports": () => <ReportsPage />,
    "/settings": () => <SettingsPage me={user} />,
  };
  return (
    <Layout user={user} pages={pages} onSignOut={onSignOut} onPassword={() => setChanging(true)}>
      {!page && pages[0] && <Navigate to={pages[0].path} replace />}
      {/* The counter stays in the page, so a half-made memo survives a look elsewhere. */}
      {pages.some((p) => p.path === "/counter") && (
        <div className="h-full" hidden={page !== "/counter"}>
          <CounterPage active={page === "/counter"} user={user} resume={resume} onResumed={resumed} />
        </div>
      )}
      {page && views[page]?.()}
      {changing && <PasswordDialog onClose={() => setChanging(false)} />}
    </Layout>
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
