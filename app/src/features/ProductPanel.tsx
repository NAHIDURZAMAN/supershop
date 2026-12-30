import { useMemo, useState } from "react";
import { ListChecks, Minus, Plus, RotateCcw, Search } from "lucide-react";
import type { Product } from "@/api";
import { useBusiness } from "@/lib/business";
import { MAX_QUANTITY, matchesSearch, type Quantities } from "./calc";
import { ProductIcon } from "./ProductIcon";
import { StepButton } from "./StepButton";

/** One product: a click adds one, a right-click takes one off. Touch screens also get − and + buttons. */
function ProductCard({ item, quantity, onChange }: { item: Product; quantity: number; onChange: (by: number) => void }) {
  const { money, t, business } = useBusiness();
  const details = business.attributes.map((f) => item.attributes[f.id]).filter((v) => v !== undefined && v !== "");
  return (
    <div
      onContextMenu={(e) => {
        e.preventDefault();
        // A long press on a touch screen arrives here too; it must not take off by accident.
        if ((e.nativeEvent as PointerEvent).pointerType !== "touch") onChange(-1);
      }}
      className={`relative flex select-none items-center gap-2.5 rounded-lg border p-3 transition-colors sm:max-xl:flex-col sm:max-xl:text-center ${
        quantity > 0 ? "border-violet-600 bg-violet-50 ring-1 ring-violet-600" : "border-gray-200 bg-white hover:border-violet-300"
      }`}
    >
      <ProductIcon item={item} className="h-14 w-14 shrink-0 xl:max-2xl:h-12 xl:max-2xl:w-12" />
      <div className="min-w-0 flex-1 sm:max-xl:w-full">
        <p className="break-words text-base font-semibold leading-snug text-gray-900 sm:max-2xl:text-sm">{item.name}</p>
        {details.length > 0 && <p className="truncate text-xs text-gray-500">{details.join(" · ")}</p>}
        <div className="mt-1 flex flex-wrap items-center gap-2 sm:max-xl:justify-center">
          <span className="mr-auto text-sm font-medium tabular-nums text-gray-600 sm:max-xl:mr-0">
            {money(item.unitPrice)}
            {item.unit && <span className="text-xs text-gray-400"> / {t(item.unit)}</span>}
          </span>
          <span className="relative z-10 hidden gap-2 max-lg:flex [@media(any-pointer:coarse)]:flex">
            <StepButton label={`${t("Less")} ${item.name}`} disabled={quantity === 0} onClick={() => onChange(-1)}>
              <Minus className="h-4 w-4" />
            </StepButton>
            <StepButton label={`${t("More")} ${item.name}`} disabled={quantity >= MAX_QUANTITY} onClick={() => onChange(1)}>
              <Plus className="h-4 w-4" />
            </StepButton>
          </span>
        </div>
      </div>
      {/* Covers the whole card, below the − and + buttons. */}
      <button
        type="button"
        onClick={() => onChange(1)}
        aria-label={`${t("Add")} ${item.name}, ${money(item.unitPrice)}`}
        className="absolute inset-0 touch-manipulation rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
      />
      {quantity > 0 && (
        <span aria-hidden className="pointer-events-none absolute right-2 top-2 flex h-7 min-w-7 items-center justify-center rounded-full bg-violet-600 px-2 text-sm font-bold tabular-nums text-white shadow">
          {quantity}
        </span>
      )}
    </div>
  );
}

/** The catalogue, with search and category filters. Enter adds the only match. */
export function ProductPanel({ products, quantities, onChange, onClear }: { products: Product[]; quantities: Quantities; onChange: (id: string, by: number) => void; onClear: () => void }) {
  const { business, t } = useBusiness();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const visible = useMemo(
    () => products.filter((item) => (!category || item.categoryId === category) && matchesSearch(item, query, business.attributes)),
    [products, category, query, business.attributes],
  );
  const chip = (active: boolean) =>
    `shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${active ? "border-violet-600 bg-violet-600 text-white" : "border-gray-200 text-gray-700 hover:border-violet-300 hover:bg-gray-50"}`;

  return (
    <section aria-labelledby="catalogue" className="rounded-lg border border-gray-200 bg-white">
      <div className="space-y-3 border-b border-gray-200 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="catalogue" className="mr-auto flex items-center gap-2 text-base font-semibold text-gray-900">
            <ListChecks className="h-5 w-5 text-violet-500" /> {t("Products")}
          </h2>
          <form
            className="relative w-full sm:w-72"
            onSubmit={(e) => {
              e.preventDefault();
              if (query.trim() && visible.length === 1) {
                onChange(visible[0].id, 1);
                setQuery("");
              }
            }}
          >
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("Search products…")}
              aria-label={t("Search products…")}
              className="w-full rounded-md border border-gray-300 bg-white py-2 pl-9 pr-3 text-sm text-gray-900 placeholder:text-gray-400 focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-200"
            />
          </form>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="contents" role="group" aria-label={t("Category")}>
            <button onClick={() => setCategory(null)} aria-pressed={!category} className={chip(!category)}>
              {t("All")}
            </button>
            {business.categories.map((c) => (
              <button key={c.id} onClick={() => setCategory(c.id)} aria-pressed={category === c.id} className={chip(category === c.id)}>
                {c.name}
              </button>
            ))}
          </div>
          <button
            onClick={onClear}
            disabled={Object.keys(quantities).length === 0}
            className="ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-md border border-violet-600 px-3 py-1.5 text-sm font-medium text-violet-700 hover:bg-violet-50 disabled:cursor-not-allowed disabled:border-gray-300 disabled:text-gray-400 disabled:hover:bg-transparent"
          >
            <RotateCcw className="h-4 w-4" /> {t("Clear all")}
          </button>
        </div>
      </div>
      <div className="p-4">
        {visible.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-3 2xl:grid-cols-4">
            {visible.map((item) => (
              <ProductCard key={item.id} item={item} quantity={quantities[item.id] ?? 0} onChange={(by) => onChange(item.id, by)} />
            ))}
          </div>
        ) : (
          <p className="py-10 text-center text-sm text-gray-500">{t("No products match.")}</p>
        )}
      </div>
    </section>
  );
}
