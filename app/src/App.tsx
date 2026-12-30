import { useEffect, useState, type FormEvent } from "react";
import { BrowserRouter, Navigate, NavLink, useLocation } from "react-router-dom";
import { LogOut, Moon, Receipt, Settings, ShoppingCart, Store, Sun, UtensilsCrossed } from "lucide-react";
import { api, type User } from "@/api";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { ConfirmHost } from "@/components/ui/ConfirmDialog";
import { TextField } from "@/components/ui/Field";
import { Spinner } from "@/components/ui/Spinner";
import { errorMessage } from "@/lib/errors";
import { ThemeProvider, useTheme } from "@/lib/theme";
import { CashierPage } from "@/pages/CashierPage";
import { MenuPage } from "@/pages/MenuPage";
import { SalesPage } from "@/pages/SalesPage";
import { SettingsPage } from "@/pages/SettingsPage";

function Login({ onDone }: { onDone: (user: User) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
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
          <Store className="h-6 w-6 text-violet-600" /> Supershop
        </h1>
        <Alert message={error} />
        <TextField label="Username" autoFocus required autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />
        <TextField label="Password" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <Button type="submit" className="w-full">Sign in</Button>
      </form>
    </div>
  );
}

const PAGES = [
  { path: "/cashier", label: "Cashier", icon: ShoppingCart, admin: false },
  { path: "/sales", label: "Sales", icon: Receipt, admin: false },
  { path: "/menu", label: "Menu", icon: UtensilsCrossed, admin: true },
  { path: "/settings", label: "Settings", icon: Settings, admin: true },
];

function Shell({ user, onSignOut }: { user: User; onSignOut: () => void }) {
  const { pathname } = useLocation();
  const { resolved, toggle } = useTheme();
  const pages = PAGES.filter((p) => !p.admin || user.role === "ADMIN");
  const page = pages.find((p) => p.path === pathname)?.path;
  return (
    <>
      <header className="flex flex-wrap items-center gap-2 bg-violet-600 px-4 py-2.5 text-white">
        <span className="mr-4 flex items-center gap-2 text-lg font-semibold">
          <Store className="h-5 w-5" /> Supershop
        </span>
        <nav className="flex gap-1">
          {pages.map(({ path, label, icon: Icon }) => (
            <NavLink key={path} to={path} className={({ isActive }) => `flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium ${isActive ? "bg-[#fff] text-[#6d28d9]" : "hover:bg-[#ffffff22]"}`}>
              <Icon className="h-4 w-4" /> {label}
            </NavLink>
          ))}
        </nav>
        <span className="ml-auto text-sm">{user.name}</span>
        <button onClick={toggle} aria-label="Change theme" className="rounded-md p-1.5 hover:bg-[#ffffff22]">
          {resolved === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
        <button onClick={onSignOut} className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm hover:bg-[#ffffff22]">
          <LogOut className="h-4 w-4" /> Sign out
        </button>
      </header>
      <main className="mx-auto w-full max-w-[1800px] p-4 sm:p-6">
        {!page && <Navigate to="/cashier" replace />}
        {/* The counter stays in the page, so a half-made memo survives a look elsewhere. */}
        <div hidden={page !== "/cashier"}>
          <CashierPage active={page === "/cashier"} />
        </div>
        {page === "/sales" && <SalesPage user={user} />}
        {page === "/menu" && <MenuPage />}
        {page === "/settings" && <SettingsPage me={user} />}
      </main>
    </>
  );
}

export default function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  useEffect(() => {
    api.me().then(setUser, () => setUser(null));
    const out = () => setUser(null);
    window.addEventListener("signed-out", out);
    return () => window.removeEventListener("signed-out", out);
  }, []);
  return (
    <ThemeProvider>
      <BrowserRouter>
        {user === undefined ? (
          <div className="flex justify-center py-20"><Spinner /></div>
        ) : user ? (
          <Shell key={user.id} user={user} onSignOut={() => void api.logout().finally(() => setUser(null))} />
        ) : (
          <Login onDone={setUser} />
        )}
        <ConfirmHost />
      </BrowserRouter>
    </ThemeProvider>
  );
}
