import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { LayoutGrid, List, Minus, PauseCircle, Plus, ScanBarcode, ShoppingCart, Tag, Trash2, UserPlus, X, FileText } from "lucide-react";
import { api, ApiError, type Customer, type Held, type NewSale, type Product, type Sale, type User } from "@/api";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Spinner } from "@/components/ui/Spinner";
import { Badge, FormDialog } from "@/components/ui/kit";
import { useToasts } from "@/components/ui/Toast";
import { matchesSearch } from "@/features/calc";
import { DocDialog, MemoDialog, type Doc } from "@/features/Memo";
import { PayCode } from "@/features/PayCode";
import { queueSale, unreachable } from "@/lib/offline";
import { ProductIcon } from "@/features/ProductIcon";
import { useBusiness } from "@/lib/business";
import { errorMessage } from "@/lib/errors";
import { latinDigits, lineMinor, newKey, parseAmount, toMinor, totals } from "@/lib/money";

interface Line {
  id: string;
  name: string;
  unitPrice: number;
  /** The listed price, to see whether the cashier changed it. */
  listed: number;
  weighed: boolean;
  quantity: number;
  discount: number;
  /** Set when each one sold needs its number. */
  needsSerial?: boolean;
  serials?: string;
}

const stored = (key: string, fallback: string) => {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
};
const store = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable */
  }
};

/** The counter: products on the left, the memo on the right, payment in its own window. */
export function CounterPage({ active, user, resume, onResumed }: { active: boolean; user: User; resume: Held | null; onResumed: () => void }) {
  const { business, reload, t, has, money, number, date } = useBusiness();
  const { toasts, push } = useToasts();
  const [products, setProducts] = useState<Product[] | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [view, setView] = useState(() => stored("counterView", "grid"));
  const [lines, setLines] = useState<Line[]>([]);
  const [discountText, setDiscountText] = useState("");
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [walkIn, setWalkIn] = useState({ name: "", phone: "" });
  const [heldId, setHeldId] = useState<string | null>(null);
  const [table, setTable] = useState("");
  const [prescription, setPrescription] = useState("");
  const [pointsText, setPointsText] = useState("");
  /** What the kitchen already has for this memo. */
  const [cooking, setCooking] = useState<Record<string, number>>({});
  const [variantsOf, setVariantsOf] = useState<Product | null>(null);
  const [weighing, setWeighing] = useState<{ product: Product; name: string } | null>(null);
  const [editing, setEditing] = useState<Line | null>(null);
  const [dialog, setDialog] = useState<"pay" | "hold" | "quote" | "customer" | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [memo, setMemo] = useState<Sale | null>(null);
  /** The paper for a sale that has not reached the server yet. */
  const [slip, setSlip] = useState<Doc | null>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const prices = useRef(new Map<string, number>());

  const may = (p: User["permissions"][number]) => user.permissions.includes(p);
  const mayDiscount = has("discounts") && may("sales.discount");
  const { decimals } = business;

  const wholesale = useRef(false);
  const priceOf = (p: Product) => (wholesale.current && p.wholesalePrice > 0 ? p.wholesalePrice : p.unitPrice);
  wholesale.current = !!customers.find((c) => c.id === customerId)?.wholesale;

  /** Reads products, prices and settings again, and says so if something in the cart changed. */
  const load = useCallback(async () => {
    try {
      const [items, people] = await Promise.all([api.products(), has("customers") ? api.customers() : Promise.resolve([]), reload()]);
      setProducts(items);
      setCustomers(people);
      setError(null);
      setLines((cart) => {
        const next = cart.flatMap((l) => {
          const p = items.find((i) => i.id === l.id);
          if (!p) return [];
          const listed = priceOf(p);
          return [listed === l.listed ? l : { ...l, listed, unitPrice: listed }];
        });
        const changed = next.length !== cart.length || next.some((l, i) => l !== cart[i]);
        if (changed) setNotice(true);
        return changed ? next : cart;
      });
      prices.current = new Map(items.map((i) => [i.id, i.unitPrice]));
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [reload, business.modules.join()]); // eslint-disable-line react-hooks/exhaustive-deps

  // Again each time the counter is opened, and every minute: prices and stock may have changed.
  useEffect(() => {
    if (!active) return;
    void load();
    const timer = window.setInterval(() => void load(), 60_000);
    return () => window.clearInterval(timer);
  }, [active, load]);

  // A held memo or quotation brought back to the counter.
  useEffect(() => {
    if (!resume) return;
    setLines(resume.cart.items.map((i) => ({ ...i, listed: prices.current.get(i.id) ?? i.unitPrice, weighed: !Number.isInteger(i.quantity), needsSerial: has("serials") && !!(products ?? []).find((p) => p.id === i.id)?.serialTracked })));
    setTable(resume.tableName);
    setCooking(resume.tableName ? Object.fromEntries(resume.cart.items.map((i) => [i.id, i.quantity])) : {});
    setDiscountText(resume.cart.discount ? String(resume.cart.discount) : "");
    setCustomerId(resume.customerId);
    setHeldId(resume.id);
    onResumed();
  }, [resume, onResumed]);

  const all = products ?? [];
  const nameOf = useCallback((p: Product) => (p.parentId ? `${all.find((x) => x.id === p.parentId)?.name ?? ""} - ${p.variant}` : p.name), [all]);
  const variants = (p: Product) => all.filter((v) => v.parentId === p.id);

  const put = (p: Product, quantity: number) => {
    setLines((cart) => {
      const found = cart.find((l) => l.id === p.id);
      if (found) return cart.map((l) => (l.id === p.id ? { ...l, quantity: Math.round((l.quantity + quantity) * 1000) / 1000 } : l));
      return [...cart, { id: p.id, name: nameOf(p), unitPrice: priceOf(p), listed: priceOf(p), weighed: p.weighed, quantity, discount: 0, needsSerial: has("serials") && p.serialTracked }];
    });
  };
  const pick = (p: Product) => {
    if (variants(p).length) setVariantsOf(p);
    else if (p.weighed) setWeighing({ product: p, name: nameOf(p) });
    else put(p, 1);
  };
  const change = (id: string, quantity: number) => setLines((cart) => (quantity <= 0 ? cart.filter((l) => l.id !== id) : cart.map((l) => (l.id === id ? { ...l, quantity } : l))));

  // Variants show up under their product, unless the search finds one by name or code.
  const tops = all.filter((p) => !p.parentId);
  const shown = query.trim()
    ? tops.filter((p) => matchesSearch(p, query, business.attributes) || variants(p).some((v) => matchesSearch({ ...v, name: `${p.name} ${v.name}` }, query, business.attributes)))
    : tops.filter((p) => !category || p.categoryId === category);

  /** A barcode scanner types the code and presses Enter. */
  const scan = (e: FormEvent) => {
    e.preventDefault();
    const code = latinDigits(query.trim()).toLowerCase();
    if (!code) return;
    const exact = all.find((p) => p.barcode?.toLowerCase() === code || (p.sku && p.sku.toLowerCase() === code));
    const hit = exact ?? (shown.length === 1 ? shown[0] : null);
    if (!hit || (hit.parentId && !all.some((p) => p.id === hit.parentId))) return push(t("No product has that code."));
    pick(hit);
    setQuery("");
  };

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "F2") {
        e.preventDefault();
        searchBox.current?.focus();
      }
      if (e.key === "F9" && lines.length) {
        e.preventDefault();
        setDialog("pay");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, lines.length]);

  const discount = mayDiscount ? parseAmount(discountText, business.numberLocale) : 0;
  const taxRate = has("tax") ? business.taxRate : 0;
  const customer = customers.find((c) => c.id === customerId) ?? null;
  // The same sums as the server: the customer's standing discount, then points, after the discount by hand.
  const gross = lines.reduce((s, l) => s + lineMinor(l, decimals), 0);
  const manual = toMinor(discount ?? 0, decimals);
  const standing = customer ? Math.round(((gross - manual) * customer.discountPercent) / 100) : 0;
  const worth = business.loyaltyValue;
  const asked = has("loyalty") && customer && worth > 0 ? Math.min(Math.floor(Number(latinDigits(pointsText)) || 0), customer.points) : 0;
  const room = Math.max(gross - manual - standing, 0);
  const pointsUsed = asked ? Math.min(asked, Math.ceil(room / toMinor(worth, decimals))) : 0;
  const pointsOff = Math.min(toMinor(pointsUsed * worth, decimals), room);
  const off = (manual + standing + pointsOff) / 10 ** decimals;
  const bill = totals({ lines, discount: off, taxRate, taxInclusive: business.taxInclusive, decimals });
  const needsRx = has("prescriptions") && lines.some((l) => all.find((p) => p.id === l.id)?.needsPrescription);
  const serialsOf = (l: Line) => (l.serials ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  const problem =
    discount === null ? t("Enter amounts as numbers.")
    : manual > gross || lines.some((l) => lineMinor(l, decimals) < 0) ? t("The discount is more than the bill.")
    : lines.some((l) => l.needsSerial && serialsOf(l).length !== l.quantity) ? t("Enter one serial number for each item that needs it.")
    : needsRx && !prescription.trim() ? t("Enter the prescription details.")
    : null;
  const count = lines.reduce((s, l) => s + (l.weighed ? 1 : l.quantity), 0);

  const clear = () => {
    setLines([]);
    setDiscountText("");
    setCustomerId(null);
    setWalkIn({ name: "", phone: "" });
    setHeldId(null);
    setTable("");
    setPrescription("");
    setPointsText("");
    setCooking({});
    setNotice(false);
    setCartOpen(false);
  };

  const hold = async (kind: "hold" | "quote", label: string) => {
    await api.hold({
      kind,
      label,
      customerId,
      tableName: table,
      total: bill.total,
      cart: { items: lines.map(({ id, name, unitPrice, quantity, discount: off }) => ({ id, name, unitPrice, quantity, discount: off })), discount: discount ?? 0 },
    });
    // The one it came from is replaced by this one.
    if (heldId) await api.removeHeld(heldId).catch(() => undefined);
    clear();
    push(kind === "hold" ? t("Memo held") : t("Quotation saved"), "success");
  };

  /** New items go to the kitchen; a table's memo is kept until it is paid. */
  const toKitchen = async () => {
    const fresh = lines.map((l) => ({ name: l.name, quantity: Math.round((l.quantity - (cooking[l.id] ?? 0)) * 1000) / 1000, id: l.id })).filter((i) => i.quantity > 0);
    if (!fresh.length) return push(t("Nothing new to send."));
    try {
      await api.sendToKitchen(table, fresh.map(({ name, quantity }) => ({ name, quantity })));
      if (table) await hold("hold", `${t("Table")} ${table}`);
      else setCooking(Object.fromEntries(lines.map((l) => [l.id, l.quantity])));
      push(t("Sent to the kitchen"), "success");
    } catch (err) {
      push(errorMessage(err));
    }
  };

  if (!products) return <div className="p-5">{error ? <Alert message={error} /> : <div className="flex justify-center py-16"><Spinner /></div>}</div>;

  const card = (p: Product) => {
    const kinds = variants(p);
    const low = p.trackStock && !kinds.length && p.stock <= p.minStock;
    const stock = p.trackStock && !kinds.length && <Badge tone={p.stock <= 0 ? "red" : low ? "amber" : "gray"}>{number(p.stock)} {p.unit && t(p.unit)}</Badge>;
    const price = kinds.length ? `${t("variants")}: ${number(kinds.length)}` : money(p.unitPrice);
    const inCart = lines.filter((l) => l.id === p.id || kinds.some((v) => v.id === l.id)).reduce((s, l) => s + l.quantity, 0);
    const badge = inCart > 0 && <span className="btn-brand absolute right-1.5 top-1.5 min-w-[1.5rem] rounded-full px-1.5 text-center text-xs font-bold leading-6">{number(inCart)}</span>;
    return view === "list" ? (
      <button key={p.id} type="button" onClick={() => pick(p)} className="card relative flex items-center gap-3 p-2 pr-10 text-left hover:border-brand-500">
        <ProductIcon item={p} className="h-10 w-10 shrink-0" />
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-gray-900">{p.name}</span>
        {stock}
        <span className="text-sm font-semibold tabular-nums text-brand-700">{price}</span>
        {badge}
      </button>
    ) : (
      <button key={p.id} type="button" onClick={() => pick(p)} className={`card group relative flex flex-col items-center gap-1.5 p-2.5 pb-3 text-center transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-lift active:scale-[.98] ${inCart ? "!border-brand-500 ring-2 ring-brand-500/20" : ""}`}>
        <span className={`flex h-24 w-full items-center justify-center rounded-xl ${inCart ? "bg-brand-100" : "bg-brand-50/70 group-hover:bg-brand-50"}`}>
          <ProductIcon item={p} className="h-20 w-20 drop-shadow-sm" />
        </span>
        <span className="line-clamp-2 min-h-[2.5rem] text-sm font-medium leading-tight text-gray-900">{p.name}</span>
        <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-sm font-bold tabular-nums text-brand-700">{price}</span>
        {stock}
        {badge}
      </button>
    );
  };

  const cart = (
    <>
      <div className="flex items-center gap-2 border-b border-gray-200 px-4 py-3">
        <h2 className="mr-auto text-sm font-semibold text-gray-900">{t("Current memo")} {count > 0 && <Badge tone="brand">{number(count)}</Badge>}</h2>
        {lines.length > 0 && (
          <Button variant="ghost" className="!px-2 !py-1 text-xs" onClick={clear}>
            <Trash2 className="h-3.5 w-3.5" /> {t("Clear")}
          </Button>
        )}
        <button type="button" className="rounded-md p-1 text-gray-500 lg:hidden" onClick={() => setCartOpen(false)} aria-label={t("Close")}><X className="h-5 w-5" /></button>
      </div>

      {has("customers") && (
        <div className="space-y-2 border-b border-gray-200 px-4 py-2.5">
          <div className="flex gap-2">
            <select className="control !py-1.5" aria-label={t("Customer")} value={customerId ?? ""} onChange={(e) => setCustomerId(e.target.value || null)}>
              <option value="">{t("Walk-in customer")}</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>{[c.name, c.phone].filter(Boolean).join(" · ")}{c.due > 0 ? ` (${t("Due")} ${money(c.due)})` : ""}</option>
              ))}
            </select>
            {may("customers.manage") && (
              <Button variant="secondary" className="!px-2.5 !py-1.5" onClick={() => setDialog("customer")} aria-label={t("Add customer")} title={t("Add customer")}>
                <UserPlus className="h-4 w-4" />
              </Button>
            )}
          </div>
          {customer && (has("loyalty") || customer.discountPercent > 0 || customer.wholesale) && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-gray-600">
              {customer.wholesale && <Badge tone="brand">{t("Wholesale price")}</Badge>}
              {customer.discountPercent > 0 && <Badge tone="green">{t("Discount")} {customer.discountPercent}%</Badge>}
              {has("loyalty") && (
                <label className="ml-auto flex items-center gap-1.5">
                  {t("Points")}: <b>{number(customer.points)}</b>
                  <input className="control !w-20 !py-0.5 text-right" inputMode="numeric" placeholder={t("Use")} aria-label={t("Use points")} value={pointsText} onChange={(e) => setPointsText(e.target.value)} />
                </label>
              )}
            </div>
          )}
          {!customerId && (
            <div className="grid grid-cols-2 gap-2">
              <input className="control !py-1.5" placeholder={t("Customer name")} aria-label={t("Customer name")} maxLength={80} value={walkIn.name} onChange={(e) => setWalkIn({ ...walkIn, name: e.target.value })} />
              <input className="control !py-1.5" placeholder={t("Phone")} aria-label={t("Phone")} inputMode="tel" maxLength={30} value={walkIn.phone} onChange={(e) => setWalkIn({ ...walkIn, phone: e.target.value })} />
            </div>
          )}
        </div>
      )}

      {has("restaurant") && (
        <div className="flex gap-2 border-b border-gray-200 px-4 py-2">
          <select className="control !py-1.5" aria-label={t("Table")} value={table} onChange={(e) => setTable(e.target.value)}>
            <option value="">{t("Takeaway")}</option>
            {[...new Set([...business.tables, ...(table ? [table] : [])])].map((name) => <option key={name} value={name}>{t("Table")} {name}</option>)}
          </select>
          <Button variant="secondary" className="shrink-0 !py-1.5" disabled={!lines.length} onClick={() => void toKitchen()}>{t("Send to kitchen")}</Button>
        </div>
      )}

      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto">
        {lines.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-6 py-8 text-center text-sm text-gray-500">
            <ShoppingCart className="h-9 w-9 text-gray-300" />
            {t("Click a product or scan a barcode to add it.")}
          </div>
        ) : (
          <ul className="divide-y divide-gray-100">
            {lines.map((l) => (
              <li key={l.id} className="px-4 py-2.5">
                <div className="flex items-start gap-2">
                  <p className="min-w-0 flex-1 break-words text-sm font-medium text-gray-900">{l.name}</p>
                  <span className="text-sm font-semibold tabular-nums text-gray-900">{money(lineMinor(l, decimals) / 10 ** decimals)}</span>
                </div>
                <div className="mt-1 flex items-center gap-1.5">
                  <button type="button" className="rounded-md border border-gray-300 p-1 hover:bg-gray-100" aria-label={`${t("Less")} ${l.name}`} onClick={() => change(l.id, Math.round((l.quantity - 1) * 1000) / 1000)}><Minus className="h-3.5 w-3.5" /></button>
                  <Quantity line={l} onChange={(n) => change(l.id, n)} />
                  <button type="button" className="rounded-md border border-gray-300 p-1 hover:bg-gray-100" aria-label={`${t("More")} ${l.name}`} onClick={() => change(l.id, Math.round((l.quantity + 1) * 1000) / 1000)}><Plus className="h-3.5 w-3.5" /></button>
                  <span className="ml-1 text-xs tabular-nums text-gray-500">× {money(l.unitPrice)}</span>
                  {l.discount > 0 && <Badge tone="green">−{money(l.discount)}</Badge>}
                  <span className="ml-auto flex">
                    {(mayDiscount || may("sales.price")) && (
                      <button type="button" className="rounded p-1 text-gray-400 hover:text-brand-600" aria-label={`${t("Price and discount")} ${l.name}`} title={t("Price and discount")} onClick={() => setEditing(l)}><Tag className="h-4 w-4" /></button>
                    )}
                    <button type="button" className="rounded p-1 text-gray-400 hover:text-[#dc2626]" aria-label={`${t("Remove")} ${l.name}`} onClick={() => change(l.id, 0)}><Trash2 className="h-4 w-4" /></button>
                  </span>
                </div>
                {l.needsSerial && (
                  <input className="control mt-1.5 !py-1 text-xs" placeholder={l.quantity > 1 ? t("Serial numbers, separated by commas") : t("Serial number")} aria-label={`${t("Serial number")} ${l.name}`} value={l.serials ?? ""} onChange={(e) => setLines((c) => c.map((x) => (x.id === l.id ? { ...x, serials: e.target.value } : x)))} />
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-2 border-t border-gray-200 bg-gray-50 p-4">
        {notice && <p role="status" className="rounded-lg bg-[#d97706]/15 px-3 py-2 text-sm text-gray-800">{t("Prices or products in this memo have changed. Check the total.")}</p>}
        <div className="flex justify-between text-sm text-gray-600"><span>{t("Subtotal")}</span><span className="tabular-nums">{money(bill.subtotal)}</span></div>
        {mayDiscount && (
          <label className="flex items-center justify-between gap-3 text-sm text-gray-600">
            {t("Discount")}
            <input className="control !w-28 !py-1 text-right" inputMode="decimal" placeholder="0" value={discountText} onChange={(e) => setDiscountText(e.target.value)} />
          </label>
        )}
        {standing + pointsOff > 0 && <div className="flex justify-between text-sm text-[#16a34a]"><span>{t("Customer's discount")}</span><span className="tabular-nums">−{money((standing + pointsOff) / 10 ** decimals)}</span></div>}
        {needsRx && <input className="control !py-1.5" placeholder={t("Prescription: doctor, patient, date")} aria-label={t("Prescription")} maxLength={200} value={prescription} onChange={(e) => setPrescription(e.target.value)} />}
        {taxRate > 0 && (
          <div className="flex justify-between text-sm text-gray-600">
            <span>{business.taxInclusive ? `${t("Includes")} ` : ""}{business.taxName} {taxRate}%</span>
            <span className="tabular-nums">{money(bill.tax)}</span>
          </div>
        )}
        <div className="flex items-baseline justify-between border-t border-gray-200 pt-2">
          <span className="text-sm font-semibold text-gray-900">{t("Total")}</span>
          <span className="text-3xl font-extrabold tabular-nums text-brand-700">{money(bill.total)}</span>
        </div>
        <Alert message={lines.length ? problem : null} />
        {has("quotes") && (
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" disabled={!lines.length || !!problem} onClick={() => setDialog("hold")}><PauseCircle className="h-4 w-4" /> {t("Hold")}</Button>
            <Button variant="secondary" disabled={!lines.length || !!problem} onClick={() => setDialog("quote")}><FileText className="h-4 w-4" /> {t("Quotation")}</Button>
          </div>
        )}
        <Button className="w-full !py-3.5 text-base" disabled={!lines.length || !!problem} onClick={() => setDialog("pay")}>
          {t("Charge")} {lines.length > 0 && money(bill.total)} <kbd className="rounded bg-[#ffffff26] px-1.5 text-xs">F9</kbd>
        </Button>
      </div>
    </>
  );

  return (
    <div className="flex h-full min-h-0">
      {toasts}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="space-y-2.5 border-b border-gray-200/80 bg-surface/70 p-3 backdrop-blur">
          <form onSubmit={scan} className="flex gap-2">
            <div className="relative flex-1">
              <ScanBarcode className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" />
              <input ref={searchBox} type="search" autoFocus className="control !py-2.5 !pl-11" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("Search or scan a barcode (F2)")} aria-label={t("Search or scan a barcode (F2)")} />
            </div>
            <Button variant="secondary" aria-label={t("Change layout")} title={t("Change layout")} onClick={() => { const next = view === "grid" ? "list" : "grid"; setView(next); store("counterView", next); }}>
              {view === "grid" ? <List className="h-4 w-4" /> : <LayoutGrid className="h-4 w-4" />}
            </Button>
          </form>
          {business.categories.length > 0 && (
            <div className="thin-scroll flex gap-1.5 overflow-x-auto pb-0.5">
              {[{ id: "", name: t("All") }, ...business.categories].map((c) => (
                <button key={c.id} type="button" aria-pressed={category === c.id} onClick={() => { setCategory(c.id); setQuery(""); }} className={`whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-medium ${category === c.id && !query ? "btn-brand border-transparent" : "border-gray-200 bg-surface text-gray-600 hover:border-brand-300 hover:text-brand-700"}`}>
                  {c.name}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="thin-scroll min-h-0 flex-1 overflow-y-auto p-3 pb-24 lg:pb-3">
          <Alert message={error} />
          {shown.length === 0 ? (
            <p className="py-16 text-center text-sm text-gray-500">{all.length ? t("No products match.") : t("No products yet. Add them under Products.")}</p>
          ) : (
            <div className={view === "list" ? "grid gap-2 xl:grid-cols-2" : "grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-2.5"}>{shown.map(card)}</div>
          )}
        </div>
      </div>

      <aside className={`${cartOpen ? "fixed inset-x-0 bottom-0 top-14 z-30 flex" : "hidden"} flex-col border-l border-gray-200/80 bg-surface lg:static lg:flex lg:w-[23rem] lg:shadow-card lg:shrink-0 xl:w-[26rem]`}>{cart}</aside>
      {!cartOpen && (
        <Button className="fixed bottom-3 left-3 right-3 z-20 !py-3.5 text-base shadow-lg lg:hidden" onClick={() => setCartOpen(true)}>
          <ShoppingCart className="h-5 w-5" /> {t("Current memo")} · {number(count)} · {money(bill.total)}
        </Button>
      )}

      {variantsOf && (
        <Modal open title={variantsOf.name} onClose={() => setVariantsOf(null)}>
          <div className="grid grid-cols-2 gap-2">
            {variants(variantsOf).map((v) => (
              <button key={v.id} type="button" className="card p-3 text-left hover:border-brand-500" onClick={() => { setVariantsOf(null); pick(v); }}>
                <span className="block font-medium text-gray-900">{v.variant}</span>
                <span className="text-sm font-semibold text-brand-700">{money(v.unitPrice)}</span>
                {v.trackStock && <span className="block text-xs text-gray-500">{t("In stock")}: {number(v.stock)}</span>}
              </button>
            ))}
          </div>
        </Modal>
      )}
      {weighing && (
        <FormDialog
          title={weighing.name}
          submit={t("Add")}
          fields={[{ name: "quantity", label: weighing.product.unit ? `${t("Quantity")} (${t(weighing.product.unit)})` : t("Quantity"), type: "number", required: true, wide: true }]}
          onClose={() => setWeighing(null)}
          onSubmit={async (v) => {
            const n = parseAmount(v.quantity, business.numberLocale);
            if (!n) throw new Error(t("Enter amounts as numbers."));
            put(weighing.product, n);
          }}
        >
          <p className="text-sm text-gray-600">{money(weighing.product.unitPrice)}{weighing.product.unit && ` / ${t(weighing.product.unit)}`}</p>
        </FormDialog>
      )}
      {editing && (
        <FormDialog
          title={editing.name}
          fields={[
            ...(may("sales.price") ? [{ name: "price", label: `${t("Price")} (${business.currencySymbol})`, type: "number" as const, required: true }] : []),
            ...(mayDiscount ? [{ name: "discount", label: `${t("Discount on this line")} (${business.currencySymbol})`, type: "number" as const }] : []),
          ]}
          initial={{ price: String(editing.unitPrice), discount: editing.discount ? String(editing.discount) : "" }}
          onClose={() => setEditing(null)}
          onSubmit={async (v) => {
            const price = "price" in v ? parseAmount(v.price, business.numberLocale) : editing.unitPrice;
            const off = "discount" in v ? parseAmount(v.discount, business.numberLocale) : editing.discount;
            if (price === null || off === null) throw new Error(t("Enter amounts as numbers."));
            if (lineMinor({ unitPrice: price, quantity: editing.quantity, discount: off }, decimals) < 0) throw new Error(t("The discount is more than the bill."));
            setLines((c) => c.map((l) => (l.id === editing.id ? { ...l, unitPrice: price, discount: off } : l)));
          }}
        />
      )}
      {(dialog === "hold" || dialog === "quote") && (
        <FormDialog
          title={dialog === "hold" ? t("Hold this memo") : t("Save as quotation")}
          fields={[{ name: "label", label: t("Note (optional)"), wide: true }]}
          onClose={() => setDialog(null)}
          onSubmit={(v) => hold(dialog, v.label)}
        />
      )}
      {dialog === "customer" && (
        <FormDialog
          title={t("Add customer")}
          fields={[{ name: "name", label: t("Name"), required: true }, { name: "phone", label: t("Phone"), type: "tel" }]}
          initial={walkIn}
          onClose={() => setDialog(null)}
          onSubmit={async (v) => {
            const made = await api.saveCustomer(null, v);
            setCustomers(await api.customers());
            setCustomerId(made.id);
          }}
        />
      )}
      {dialog === "pay" && (
        <Payment
          total={bill.total}
          customer={customer}
          onClose={() => setDialog(null)}
          onPay={async (payments, clientKey) => {
            const request: NewSale = {
              clientKey,
              items: lines.map((l) => ({ id: l.id, quantity: l.quantity, discount: l.discount, ...(l.unitPrice !== l.listed && { price: l.unitPrice }), ...(l.needsSerial && { serials: serialsOf(l) }) })),
              total: bill.total,
              discount: discount!,
              payments,
              customerId,
              customerName: walkIn.name,
              customerPhone: walkIn.phone,
              heldId,
              tableName: table,
              prescription: prescription.trim(),
              usePoints: pointsUsed,
            };
            let sale: Sale;
            try {
              sale = await api.sell(request);
            } catch (err) {
              if (!unreachable(err)) throw err;
              // Kept on this computer and sent when the server is back.
              const soldAt = new Date().toISOString();
              queueSale({ sale: { ...request, soldAt }, total: bill.total });
              const paid = payments.reduce((s, p) => s + p.amount, 0);
              setSlip({
                title: business.receiptTitle,
                number: t("Memo number to follow"),
                when: date(soldAt, true),
                meta: customer ? [[t("Customer"), customer.name]] : [],
                items: lines.map((l) => ({ ...l, subtotal: lineMinor(l, decimals) / 10 ** decimals, serials: serialsOf(l) })),
                totals: [
                  ...(off ? [[t("Discount"), money(-off)] as [string, string]] : []),
                  ...(taxRate ? [[`${business.taxName} ${taxRate}%`, money(bill.tax)] as [string, string]] : []),
                  [t("TOTAL"), money(bill.total), true],
                  [t("Paid"), money(Math.min(paid, bill.total))],
                  ...(paid > bill.total ? [[t("Change"), money((toMinor(paid, decimals) - toMinor(bill.total, decimals)) / 10 ** decimals)] as [string, string]] : []),
                ],
              });
              clear();
              setDialog(null);
              push(t("Server not reachable. The sale is saved here and will be sent."), "success");
              return;
            }
            clear();
            setDialog(null);
            setMemo(sale);
            void load();
          }}
          onFail={() => void load()}
        />
      )}
      {slip && <DocDialog doc={slip} title={t("Sale saved on this computer")} onClose={() => setSlip(null)} />}
      {memo && <MemoDialog sale={memo} title={`${t("Sale done")} — ${t("Memo")} #${memo.memoNo}`} onClose={() => { setMemo(null); searchBox.current?.focus(); }} />}
    </div>
  );
}

/** The quantity of a line; weighed goods take decimals. */
function Quantity({ line, onChange }: { line: Line; onChange: (n: number) => void }) {
  const { t } = useBusiness();
  const [text, setText] = useState<string | null>(null);
  return (
    <input
      aria-label={`${t("Qty")} ${line.name}`}
      inputMode={line.weighed ? "decimal" : "numeric"}
      value={text ?? String(line.quantity)}
      onFocus={(e) => e.target.select()}
      onBlur={() => setText(null)}
      onChange={(e) => {
        const typed = latinDigits(e.target.value).replace(",", ".");
        if (!(line.weighed ? /^\d*\.?\d{0,3}$/ : /^\d*$/).test(typed)) return;
        setText(typed);
        if (Number(typed) > 0) onChange(Number(typed));
      }}
      className="w-14 rounded-md border border-gray-300 bg-surface py-0.5 text-center text-sm tabular-nums text-gray-900"
    />
  );
}

interface Part {
  methodId: string;
  text: string;
}

/** Taking the money: one method or several, with change or a due. */
function Payment({ total, customer, onPay, onFail, onClose }: {
  total: number; customer: Customer | null;
  onPay: (payments: { methodId: string; amount: number; reference: string }[], clientKey: string) => Promise<void>;
  onFail: () => void; onClose: () => void;
}) {
  const { business, t, money } = useBusiness();
  const methods = business.paymentMethods.filter((m) => m.active);
  const [references, setReferences] = useState<Record<string, string>>({});
  // An empty amount means "exactly what is left".
  const [parts, setParts] = useState<Part[]>([{ methodId: methods[0]?.id ?? "", text: "" }]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Stays the same until the sale is through, so trying again can't charge twice.
  const key = useRef(newKey());
  const { decimals } = business;
  const unit = 10 ** decimals;
  const typed = parts.map((p) => (p.text.trim() === "" ? null : parseAmount(p.text, business.numberLocale)));
  const bad = parts.some((p, i) => p.text.trim() !== "" && typed[i] === null);
  const fixed = typed.reduce<number>((s, n) => s + toMinor(n ?? 0, decimals), 0);
  const blank = typed.findIndex((n, i) => n === null && parts[i].text.trim() === "");
  const amounts = typed.map((n, i) => (i === blank ? Math.max(toMinor(total, decimals) - fixed, 0) / unit : (n ?? 0)));
  const received = amounts.reduce((s, a) => s + toMinor(a, decimals), 0);
  const balance = (received - toMinor(total, decimals)) / unit;
  const nonCash = amounts.reduce((s, a, i) => s + (methods.find((m) => m.id === parts[i].methodId)?.isCash ? 0 : toMinor(a, decimals)), 0);
  const problem =
    bad ? t("Enter amounts as numbers.")
    : nonCash > toMinor(total, decimals) ? t("Only cash can be more than the total.")
    : balance < 0 && !customer ? `${money(-balance)} ${t("still to be paid. Choose a customer to leave a due.")}`
    : null;
  const set = (i: number, patch: Partial<Part>) => setParts((list) => list.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const single = parts.length === 1;
  const cash = methods.find((m) => m.id === parts[0].methodId)?.isCash;
  const notes = [...new Set([total, ...[50, 100, 500, 1000].map((n) => Math.ceil(total / n) * n)])].filter((n) => n >= total).slice(0, 5);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || problem) return;
    setBusy(true);
    setError(null);
    try {
      await onPay(parts.map((p, i) => ({ methodId: p.methodId, amount: amounts[i], reference: references[p.methodId]?.trim() ?? "" })), key.current);
    } catch (err) {
      setError(errorMessage(err));
      // The first attempt did get through: another press is then a new memo, on purpose.
      if (err instanceof ApiError && err.code === "ALREADY_SAVED") key.current = newKey();
      onFail();
      setBusy(false);
    }
  };

  return (
    <Modal open title={t("Payment")} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div className="rounded-xl bg-gray-50 p-4 text-center">
          <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{t("Total payable")}</p>
          <p className="text-4xl font-bold tabular-nums text-gray-900">{money(total)}</p>
          {customer && <p className="mt-1 text-sm text-gray-600">{customer.name}</p>}
        </div>
        {parts.map((p, i) => (
          <div key={i} className="space-y-2">
            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4" role="group" aria-label={t("Payment method")}>
              {methods.map((m) => (
                <button key={m.id} type="button" aria-pressed={p.methodId === m.id} onClick={() => set(i, { methodId: m.id })} className={`truncate rounded-lg border px-1 py-2 text-sm font-medium ${p.methodId === m.id ? "border-brand-600 bg-brand-600 text-[#fff]" : "border-gray-300 text-gray-700 hover:border-brand-300"}`}>
                  {t(m.name)}
                </button>
              ))}
            </div>
            {methods.filter((m) => m.id === p.methodId && !m.isCash).map((m) => (
              <div key={m.id} className="space-y-2">
                <PayCode method={m} />
                <input className="control !py-1.5" maxLength={60} placeholder={t("Transaction number (optional)")} aria-label={t("Transaction number (optional)")} value={references[m.id] ?? ""} onChange={(e) => setReferences({ ...references, [m.id]: e.target.value })} />
              </div>
            ))}
            <div className="flex items-center gap-2">
              <input className="control text-right text-lg" inputMode="decimal" autoFocus={i === 0} aria-label={t("Amount")} placeholder={money(i === blank ? amounts[i] : 0)} value={p.text} onChange={(e) => set(i, { text: e.target.value })} />
              {!single && <button type="button" className="p-1 text-gray-400 hover:text-[#dc2626]" aria-label={t("Remove")} onClick={() => setParts((list) => list.filter((_, j) => j !== i))}><X className="h-4 w-4" /></button>}
            </div>
          </div>
        ))}
        {single && cash && total > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {notes.map((n) => (
              <button key={n} type="button" onClick={() => set(0, { text: String(n) })} className="rounded-lg border border-gray-300 px-2.5 py-1 text-sm tabular-nums hover:bg-gray-100">{money(n)}</button>
            ))}
          </div>
        )}
        {parts.length < Math.min(methods.length, 6) && (
          <button type="button" className="text-sm font-medium text-brand-600 hover:underline" onClick={() => setParts((list) => [...list, { methodId: methods.find((m) => !list.some((x) => x.methodId === m.id))?.id ?? methods[0].id, text: "" }])}>
            + {t("Split with another method")}
          </button>
        )}
        <div className={`flex justify-between rounded-lg px-3 py-2 text-sm font-semibold ${balance < 0 ? "bg-[#d97706]/15 text-gray-900" : "bg-[#16a34a]/10 text-gray-900"}`}>
          <span>{balance < 0 ? t("Due") : t("Change")}</span>
          <span className="tabular-nums">{money(Math.abs(balance))}</span>
        </div>
        <Alert message={problem ?? error} />
        <Button type="submit" className="w-full !py-3 text-base" disabled={busy || !!problem || !methods.length}>
          {busy ? t("Saving…") : t("Complete sale & memo")}
        </Button>
      </form>
    </Modal>
  );
}
