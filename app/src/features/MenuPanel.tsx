import { useMemo, useState } from "react";
import { Apple, CakeSlice, Coffee, Cookie, LayoutGrid, ListChecks, Minus, Plus, RotateCcw, Search, Soup } from "lucide-react";
import type { FoodCategory, FoodItem } from "@/api";
import { MAX_QUANTITY, formatBdt, matchesSearch, type Quantities } from "./calc";
import { FoodIcon } from "./FoodIcon";
import { StepButton } from "./StepButton";

export const CATEGORIES: { key: FoodCategory; label: string; icon: typeof Coffee; color: string }[] = [
  { key: "cakes", label: "Cakes", icon: CakeSlice, color: "text-pink-500" },
  { key: "drinks", label: "Drinks", icon: Coffee, color: "text-sky-500" },
  { key: "snacks", label: "Snacks", icon: Cookie, color: "text-amber-500" },
  { key: "meals", label: "Meals", icon: Soup, color: "text-orange-500" },
  { key: "fruits", label: "Fruits", icon: Apple, color: "text-green-500" },
];

/**
 * One food: a click adds one, a right-click takes one off. Touch screens have no right-click, so they
 * (and narrow windows) also get − and + buttons. The picture is on the left, or on top where three cards
 * in a row leave too little width for that.
 */
function FoodCard({ item, quantity, onChange }: { item: FoodItem; quantity: number; onChange: (by: number) => void }) {
  return (
    <div
      onContextMenu={(e) => {
        e.preventDefault();
        // A long press on a touch screen arrives here too; it must not take food off by accident.
        if ((e.nativeEvent as PointerEvent).pointerType !== "touch") onChange(-1);
      }}
      className={`relative flex select-none items-center gap-2.5 rounded-lg border p-3 transition-colors sm:max-xl:flex-col sm:max-xl:text-center ${
        quantity > 0 ? "border-violet-600 bg-violet-50 ring-1 ring-violet-600" : "border-gray-200 bg-white hover:border-violet-300"
      }`}
    >
      <FoodIcon item={item} className="h-14 w-14 shrink-0 xl:max-2xl:h-12 xl:max-2xl:w-12" />
      <div className="min-w-0 flex-1 sm:max-xl:flex sm:max-xl:w-full sm:max-xl:flex-col">
        <p lang="bn" className="break-words text-base font-semibold leading-snug text-gray-900 sm:max-2xl:text-sm">
          {/* As wide as the quantity badge, to keep the name clear of it. */}
          <span aria-hidden className="invisible float-right h-6 min-w-7 px-2 text-sm font-bold tabular-nums sm:max-xl:hidden">
            {quantity || ""}
          </span>
          {item.name}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-2 sm:max-xl:mt-auto sm:max-xl:justify-center sm:max-xl:pt-1">
          <span className="mr-auto text-sm font-medium tabular-nums text-gray-600 sm:max-xl:mr-0">{formatBdt(item.unitPrice)}</span>
          <span className="relative z-10 hidden gap-2 max-lg:flex [@media(any-pointer:coarse)]:flex">
            <StepButton label={`Less ${item.name}`} disabled={quantity === 0} onClick={() => onChange(-1)}>
              <Minus className="h-4 w-4" />
            </StepButton>
            <StepButton label={`More ${item.name}`} disabled={quantity >= MAX_QUANTITY} onClick={() => onChange(1)}>
              <Plus className="h-4 w-4" />
            </StepButton>
          </span>
        </div>
      </div>
      {/* Covers the whole card, below the − and + buttons. */}
      <button
        type="button"
        onClick={() => onChange(1)}
        aria-label={`Add ${item.name}, ${formatBdt(item.unitPrice)}${quantity > 0 ? `, ${quantity} selected` : ""}`}
        className="absolute inset-0 touch-manipulation rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
      />
      {quantity > 0 && (
        <span
          data-quantity
          aria-hidden
          className="pointer-events-none absolute right-2 top-2 flex h-7 min-w-7 items-center justify-center rounded-full bg-violet-600 px-2 text-sm font-bold tabular-nums text-white shadow"
        >
          {quantity}
        </span>
      )}
    </div>
  );
}

/** Left panel: the menu, with search and category filters. */
export function MenuPanel({
  menu,
  quantities,
  onChange,
  onClear,
}: {
  menu: FoodItem[];
  quantities: Quantities;
  /** Adds `by` to an item's quantity. */
  onChange: (id: string, by: number) => void;
  onClear: () => void;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<FoodCategory | null>(null);
  const visible = useMemo(
    () => menu.filter((item) => (!category || item.category === category) && matchesSearch(item, query)),
    [menu, category, query],
  );
  const chip = (active: boolean) =>
    `inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm sm:max-2xl:px-2.5 font-medium transition-colors ${
      active ? "border-violet-600 bg-violet-600 text-white" : "border-gray-200 text-gray-700 hover:border-violet-300 hover:bg-gray-50"
    }`;

  return (
    <section aria-labelledby="food-menu-title" className="rounded-lg border border-gray-200 bg-white">
      <div className="space-y-3 border-b border-gray-200 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="food-menu-title" className="mr-auto flex items-center gap-2 text-base font-semibold text-gray-900">
            <ListChecks className="h-5 w-5 text-violet-500" /> Menu Selection
          </h2>
          <div className="relative w-full sm:w-60">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search food items…"
              aria-label="Search food items"
              className="w-full rounded-md border border-gray-300 bg-white py-2 pl-9 pr-3 text-sm text-gray-900 placeholder:text-gray-400 focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-200"
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:max-2xl:gap-1.5">
          <div className="contents" role="group" aria-label="Category">
            <button onClick={() => setCategory(null)} aria-pressed={!category} className={chip(!category)}>
              <LayoutGrid className="h-4 w-4" /> All Items
            </button>
            {CATEGORIES.map(({ key, label, icon: Icon, color }) => (
              <button key={key} onClick={() => setCategory(key)} aria-pressed={category === key} className={chip(category === key)}>
                <Icon className={`h-4 w-4 ${category === key ? "" : color}`} /> {label}
              </button>
            ))}
          </div>
          <button
            onClick={onClear}
            disabled={Object.keys(quantities).length === 0}
            className="ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-md border border-violet-600 px-3 py-1.5 text-sm font-medium text-violet-700 sm:max-2xl:px-2.5 hover:bg-violet-50 disabled:cursor-not-allowed disabled:border-gray-300 disabled:text-gray-400 disabled:hover:bg-transparent"
          >
            <RotateCcw className="h-4 w-4" /> Clear All
          </button>
        </div>
      </div>
      <div className="p-4">
        {visible.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-3 2xl:grid-cols-4">
            {visible.map((item) => (
              <FoodCard key={item.id} item={item} quantity={quantities[item.id] ?? 0} onChange={(by) => onChange(item.id, by)} />
            ))}
          </div>
        ) : (
          <p className="py-10 text-center text-sm text-gray-500">No food items match{query.trim() ? ` “${query.trim()}”` : ""}.</p>
        )}
      </div>
    </section>
  );
}
