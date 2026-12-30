import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, type Business, type Module } from "@/api";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { errorMessage } from "./errors";
import { translator, type Translate } from "./i18n";
import { applyBrand } from "./brand";
import { useTheme } from "./theme";

interface Value {
  business: Business;
  /** Reads the settings again, after a change or to pick up someone else's. */
  reload: () => Promise<Business>;
  t: Translate;
  has: (module: Module) => boolean;
  money: (amount: number) => string;
  number: (n: number) => string;
  /** A day ("2026-12-30"), or with `time`, a moment in the business's time zone. */
  date: (value: string, time?: boolean) => string;
}
const Context = createContext<Value | null>(null);
export const useBusiness = () => useContext(Context)!;

function formatters(b: Business) {
  const number = (n: number) => n.toLocaleString(b.numberLocale);
  const money = (amount: number) => {
    const fraction = Number.isInteger(amount) ? 0 : b.decimals;
    const text = Math.abs(amount).toLocaleString(b.numberLocale, { minimumFractionDigits: fraction, maximumFractionDigits: fraction });
    return `${amount < 0 ? "−" : ""}${b.currencySymbol}${text}`;
  };
  const date = (value: string, time = false) => {
    const day = value.length === 10;
    const at = new Date(day ? `${value}T12:00:00Z` : value);
    const lang = b.language === "bn" ? "bn-BD" : "en-GB";
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat(lang, { timeZone: day ? "UTC" : b.timeZone, year: "numeric", month: b.dateFormat.includes("MMM") ? "short" : "2-digit", day: "2-digit" })
        .formatToParts(at)
        .map((p) => [p.type, p.value]),
    );
    const text = b.dateFormat.replace("dd", parts.day).replace(/MMM|MM/, parts.month).replace("yyyy", parts.year);
    return time && !day ? `${text}, ${at.toLocaleTimeString(lang, { timeZone: b.timeZone, hour: "2-digit", minute: "2-digit", hour12: b.hour12 })}` : text;
  };
  return { number, money, date };
}

export function BusinessProvider({ children }: { children: ReactNode }) {
  const [business, setBusiness] = useState<Business | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    const next = await api.business();
    setBusiness((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
    return next;
  }, []);
  const first = useCallback(() => {
    setError(null);
    reload().catch((err) => setError(errorMessage(err)));
  }, [reload]);
  useEffect(first, [first]);
  const { resolved } = useTheme();
  useEffect(() => {
    if (business) applyBrand(business.brandColor, resolved === "dark");
  }, [business, resolved]);
  useEffect(() => {
    if (!business) return;
    document.title = business.name;
    document.documentElement.lang = business.language;
  }, [business]);

  const value = useMemo<Value | null>(
    () => business && { business, reload, t: translator(business.language), has: (m) => business.modules.includes(m), ...formatters(business) },
    [business, reload],
  );
  if (!value) {
    return error ? (
      <div className="space-y-3 p-6">
        <Alert message={error} />
        <Button onClick={first}>Try again</Button>
      </div>
    ) : (
      <div className="flex justify-center py-20">
        <Spinner />
      </div>
    );
  }
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
