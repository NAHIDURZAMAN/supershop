import { useEffect, useState, type ReactNode } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { BarChart3, Boxes, Contact, KeyRound, LayoutDashboard, LogOut, Menu, Monitor, Moon, Package, PanelLeftClose, PanelLeftOpen, PauseCircle, Receipt, Settings, ShoppingCart, Store, Sun, Truck, Wallet, Banknote } from "lucide-react";
import type { User } from "@/api";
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
      <aside className={`fixed inset-y-0 left-0 z-50 flex w-60 shrink-0 flex-col bg-side text-[#cbd5e1] transition-transform lg:static lg:translate-x-0 ${open ? "" : "-translate-x-full"} ${narrow ? "lg:w-[68px]" : ""}`}>
        <div className={`flex h-14 items-center gap-2.5 border-b border-[#ffffff14] px-4 ${narrow ? "lg:justify-center lg:px-0" : ""}`}>
          {business.logoUrl ? (
            <img src={business.logoUrl} alt="" className="h-8 w-8 shrink-0 rounded-lg bg-[#fff] object-contain" />
          ) : (
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-600 text-[#fff]"><Store className="h-4 w-4" /></span>
          )}
          <span className={`truncate font-semibold text-[#fff] ${narrow ? "lg:hidden" : ""}`}>{business.name}</span>
        </div>
        <nav className="flex-1 overflow-y-auto px-2.5 py-3" aria-label={business.name}>
          {groups.map((group) => (
            <div key={group} className="mb-3">
              <p className={`px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[#64748b] ${narrow ? "lg:hidden" : ""}`}>{t(group)}</p>
              {pages.filter((p) => p.group === group).map(({ path, label, icon: Icon }) => (
                <NavLink key={path} to={path} title={t(label)} className={({ isActive }) => `mb-0.5 flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium ${narrow ? "lg:justify-center" : ""} ${isActive ? "bg-brand-600 text-[#fff]" : "hover:bg-[#ffffff12] hover:text-[#fff]"}`}>
                  <Icon className="h-[18px] w-[18px] shrink-0" />
                  <span className={narrow ? "lg:hidden" : ""}>{t(label)}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <button type="button" onClick={collapse} aria-label={t("Collapse menu")} className="hidden items-center justify-center border-t border-[#ffffff14] py-2.5 text-[#64748b] hover:text-[#fff] lg:flex">
          {narrow ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-gray-200 bg-surface px-3 sm:px-5">
          <button type="button" className={`${icon} lg:hidden`} onClick={() => setOpen(true)} aria-label={t("Menu")}><Menu className="h-5 w-5" /></button>
          <h1 className="mr-auto truncate text-lg font-semibold text-gray-900">{current ? t(current.label) : ""}</h1>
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
        <main className="min-h-0 flex-1 overflow-y-auto">{children}</main>
      </div>
    </div>
  );
}
