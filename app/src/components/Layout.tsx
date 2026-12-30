import { useEffect, useState, type ReactNode } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { BarChart3, Boxes, Contact, KeyRound, LayoutDashboard, LogOut, Menu, Monitor, Moon, Package, PanelLeftClose, PanelLeftOpen, PauseCircle, QrCode, ChefHat, Receipt, Settings, ShoppingCart, Store, Sun, Truck, Wallet, Banknote } from "lucide-react";
import { chosenBranch, type User } from "@/api";
import { WaitingSales } from "@/features/Waiting";
import { useBusiness } from "@/lib/business";
import { useTheme } from "@/lib/theme";

export interface PageDef {
  path: string;
  label: string;
  group: string;
  icon: typeof Store;
  show: boolean;
}

/** Every screen, grouped as in the sidebar. A screen is listed only if its module is on and the person may use it. */
export function usePages(user: User): PageDef[] {
  const { has } = useBusiness();
  const may = (...p: User["permissions"]) => p.some((x) => user.permissions.includes(x));
  const page = (group: string, path: string, label: string, icon: typeof Store, show: boolean) => ({ group, path, label, icon, show });
  return [
    page("Overview", "/dashboard", "Dashboard", LayoutDashboard, may("reports.view")),
    page("Selling", "/counter", "Counter", ShoppingCart, may("sales.create")),
    page("Selling", "/pay-codes", "Payment QR", QrCode, may("sales.create")),
    page("Selling", "/kitchen", "Kitchen", ChefHat, has("restaurant") && may("sales.create")),
    page("Selling", "/sales", "Sales", Receipt, may("sales.create", "sales.view_all")),
    page("Selling", "/held", "Held & quotations", PauseCircle, has("quotes") && may("sales.create")),
    page("Selling", "/customers", "Customers", Contact, has("customers") && may("customers.manage")),
    page("Stock", "/products", "Products", Package, may("products.manage")),
    page("Stock", "/inventory", "Inventory", Boxes, has("inventory") && may("inventory.manage")),
    page("Stock", "/purchases", "Purchases", Truck, has("purchases") && may("purchases.manage")),
    page("Money", "/expenses", "Expenses", Wallet, has("expenses") && may("expenses.manage")),
    page("Money", "/drawer", "Cash drawer", Banknote, has("shifts") && may("sales.create")),
    page("Money", "/reports", "Reports", BarChart3, may("reports.view")),
    page("System", "/settings", "Settings", Settings, may("settings.manage", "users.manage")),
  ].filter((p) => p.show);
}

const stored = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

export function Layout({ user, pages, onSignOut, onPassword, children }: { user: User; pages: PageDef[]; onSignOut: () => void; onPassword: () => void; children: ReactNode }) {
  const { business, t } = useBusiness();
  const { mode, resolved, setMode } = useTheme();
  // Light, then dark, then whatever the computer uses.
  const nextTheme = mode === "light" ? "dark" : mode === "dark" ? "system" : "light";
  const { pathname } = useLocation();
  const [narrow, setNarrow] = useState(() => stored("sidebar") === "narrow");
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);
  const { has } = useBusiness();
  const branches = business.branches.filter((b) => b.active);
  const saved = chosenBranch();
  const branch = user.branchId ?? (saved === "all" || branches.some((b) => b.id === saved) ? saved : (branches[0]?.id ?? ""));
  const pickBranch = (id: string) => {
    try {
      localStorage.setItem("branch", id);
    } catch {
      /* storage unavailable */
    }
    // Everything on screen belongs to the old branch.
    window.location.reload();
  };
  const current = pages.find((p) => p.path === pathname);
  const groups = [...new Set(pages.map((p) => p.group))];
  const collapse = () => {
    setNarrow(!narrow);
    try {
      localStorage.setItem("sidebar", narrow ? "wide" : "narrow");
    } catch {
      /* storage unavailable */
    }
  };
  const icon = "rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-gray-900";

  return (
    <div className="flex h-dvh overflow-hidden">
      {open && <div className="fixed inset-0 z-40 bg-[#0b0d12]/60 lg:hidden" onClick={() => setOpen(false)} />}
      <aside className={`fixed inset-y-0 left-0 z-50 flex w-60 shrink-0 flex-col border-r border-gray-200/80 bg-surface transition-transform lg:static lg:translate-x-0 ${open ? "" : "-translate-x-full"} ${narrow ? "lg:w-[68px]" : ""}`}>
        <div className={`flex h-14 items-center gap-2.5 px-4 ${narrow ? "lg:justify-center lg:px-0" : ""}`}>
          {business.logoUrl ? (
            <img src={business.logoUrl} alt="" className="h-9 w-9 shrink-0 rounded-xl border border-gray-200 bg-[#fff] object-contain" />
          ) : (
            <span className="btn-brand flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"><Store className="h-4 w-4" /></span>
          )}
          <span className={`truncate text-[15px] font-bold text-gray-900 ${narrow ? "lg:hidden" : ""}`}>{business.name}</span>
        </div>
        <nav className="flex-1 overflow-y-auto px-2.5 py-3" aria-label={business.name}>
          {groups.map((group) => (
            <div key={group} className="mb-3">
              <p className={`px-2.5 pb-1 text-[10px] font-bold uppercase tracking-widest text-gray-400 ${narrow ? "lg:hidden" : ""}`}>{t(group)}</p>
              {pages.filter((p) => p.group === group).map(({ path, label, icon: Icon }) => (
                <NavLink key={path} to={path} title={t(label)} className={({ isActive }) => `mb-0.5 flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${narrow ? "lg:justify-center" : ""} ${isActive ? "btn-brand" : "text-gray-600 hover:bg-brand-50 hover:text-brand-700"}`}>
                  <Icon className="h-[18px] w-[18px] shrink-0" />
                  <span className={narrow ? "lg:hidden" : ""}>{t(label)}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <button type="button" onClick={collapse} aria-label={t("Collapse menu")} className="hidden items-center justify-center border-t border-gray-200/80 py-2.5 text-gray-400 hover:text-brand-600 lg:flex">
          {narrow ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-gray-200/80 bg-surface/80 px-3 backdrop-blur sm:px-5">
          <button type="button" className={`${icon} lg:hidden`} onClick={() => setOpen(true)} aria-label={t("Menu")}><Menu className="h-5 w-5" /></button>
          <h1 className="mr-auto truncate text-lg font-semibold text-gray-900">{current ? t(current.label) : ""}</h1>
          {has("branches") && branches.length > 0 && (
            <select className="control !w-auto !py-1.5 max-w-[11rem]" aria-label={t("Branch")} value={branch} disabled={!!user.branchId} onChange={(e) => pickBranch(e.target.value)}>
              {!user.branchId && <option value="all">{t("All branches")}</option>}
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          )}
          <button type="button" className={icon} onClick={() => setMode(nextTheme)} aria-label={t("Change theme")} title={`${t("Change theme")}: ${t(mode)}`}>
            {mode === "system" ? <Monitor className="h-4 w-4" /> : resolved === "dark" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>
          <button type="button" className={icon} onClick={onPassword} aria-label={t("Change password")} title={t("Change password")}><KeyRound className="h-4 w-4" /></button>
          <div className="hidden items-center gap-2 border-l border-gray-200 pl-3 sm:flex">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-brand-700">{[...user.name][0]?.toUpperCase()}</span>
            <span className="text-xs leading-tight">
              <span className="block font-semibold text-gray-900">{user.name}</span>
              <span className="text-gray-500">{t(user.role)}</span>
            </span>
          </div>
          <button type="button" className={icon} onClick={onSignOut} aria-label={t("Sign out")} title={t("Sign out")}><LogOut className="h-4 w-4" /></button>
        </header>
        <WaitingSales />
        <main className="min-h-0 flex-1 overflow-y-auto">{children}</main>
      </div>
    </div>
  );
}
