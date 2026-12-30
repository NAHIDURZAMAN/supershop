import { useCallback, useEffect, useMemo, useState } from "react";
import { Pencil, Plus, Search, Trash2, UtensilsCrossed } from "lucide-react";
import { api, type FoodItem as FoodMenuItem } from "@/api";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { confirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Spinner } from "@/components/ui/Spinner";
import { useToasts } from "@/components/ui/Toast";
import { FoodIcon } from "@/features/FoodIcon";
import { FoodItemDialog } from "@/features/FoodItemDialog";
import { formatBdt, matchesSearch } from "@/features/calc";
import { errorMessage } from "@/lib/errors";

/** Settings → Food Menu Management (admins): the foods and prices of the calculator. */
export function MenuPage() {
  const { toasts, push } = useToasts();
  const [items, setItems] = useState<FoodMenuItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [dialog, setDialog] = useState<{ item: FoodMenuItem | null } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setItems(await api.menu(true));
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);
  useEffect(() => {
    setItems(null);
    void load();
  }, [load]);

  // The serial number is the food's place on the menu, so it stays the same while searching.
  const rows = useMemo(() => (items ?? []).map((item, i) => ({ item, sl: i + 1 })).filter(({ item }) => matchesSearch(item, query)), [items, query]);

  const run = async (item: FoodMenuItem, action: () => Promise<string>) => {
    setBusyId(item.id);
    try {
      push(await action(), "success");
      await load();
    } catch (err) {
      push(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const toggle = (item: FoodMenuItem) =>
    run(item, async () => {
      await api.updateFood(item.id, { active: !item.active });
      return `“${item.name}” is now ${item.active ? "inactive" : "active"}`;
    });

  const remove = async (item: FoodMenuItem) => {
    const ok = await confirmDialog({
      title: "Delete food",
      message: (
        <>
          Delete <span className="font-semibold text-gray-900">“{item.name}”</span> from the menu? Memos already made keep its name and price.
        </>
      ),
    });
    if (!ok) return;
    await run(item, async () => {
      await api.removeFood(item.id);
      return `“${item.name}” deleted`;
    });
  };

  const addButton = (
    <Button className="w-full sm:w-auto" onClick={() => setDialog({ item: null })}>
      <Plus className="h-4 w-4" /> Add New Food
    </Button>
  );

  return (
    <div className="space-y-4">
      {toasts}
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto min-w-0">
          <h2 className="text-base font-semibold text-gray-900">Food Menu Management</h2>
          <p className="text-sm text-gray-500">Changes appear at the cashier counter.</p>
        </div>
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
        {addButton}
      </div>
      <Alert message={error} />
      {!items && !error && (
        <div className="flex justify-center py-10">
          <Spinner />
        </div>
      )}
      {items?.length === 0 && <EmptyState icon={<UtensilsCrossed className="h-8 w-8" />} title="No food on the menu yet." />}
      {items && items.length > 0 && (
        <section className="overflow-hidden rounded-lg border border-gray-200 bg-white">
          <h3 className="border-b border-gray-200 px-4 py-3 text-sm font-semibold text-gray-900 sm:px-5">
            Food items ({items.length}) <span className="font-normal text-gray-500">· {items.filter((i) => i.active).length} active</span>
          </h3>
          {rows.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-gray-500">No food items match “{query.trim()}”.</p>
          ) : (
            <table className="block w-full text-left text-sm md:table">
              <thead className="hidden bg-gray-50 text-xs uppercase tracking-wide text-gray-500 md:table-header-group">
                <tr>
                  <th className="px-5 py-2 font-medium">SL</th>
                  <th className="px-3 py-2 font-medium">Food Name</th>
                  <th className="px-3 py-2 text-right font-medium">Unit Price</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-5 py-2 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="block divide-y divide-gray-100 md:table-row-group">
                {rows.map(({ item, sl }) => (
                  <tr key={item.id} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-3 md:table-row md:p-0">
                    <td className="hidden px-5 py-2.5 tabular-nums text-gray-500 md:table-cell">{sl}</td>
                    <td className="block w-full md:table-cell md:w-auto md:px-3 md:py-2.5">
                      <div className={`flex items-center gap-3 ${item.active ? "" : "opacity-50"}`}>
                        <FoodIcon item={item} className="h-9 w-9 shrink-0" />
                        <span className="min-w-0 break-words font-medium text-gray-900">
                          <span className="font-normal text-gray-500 md:hidden">{sl}. </span>
                          {item.name}
                        </span>
                      </div>
                    </td>
                    <td className="block pl-12 font-medium tabular-nums text-gray-900 md:table-cell md:px-3 md:py-2.5 md:text-right">{formatBdt(item.unitPrice)}</td>
                    <td className="block w-full pl-12 md:table-cell md:w-auto md:px-3 md:py-2.5">
                      <div className="flex items-center">
                        <button
                          role="switch"
                          aria-checked={item.active}
                          aria-label={`${item.name}: active`}
                          title={item.active ? "Deactivate" : "Activate"}
                          disabled={busyId === item.id}
                          onClick={() => void toggle(item)}
                          className="flex items-center gap-2 disabled:opacity-60"
                        >
                          <span className={`flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${item.active ? "bg-green-600" : "bg-gray-300"}`}>
                            <span className={`h-4 w-4 rounded-full bg-[#fff] shadow transition-transform ${item.active ? "translate-x-4" : ""}`} />
                          </span>
                          <span className={`text-xs font-medium ${item.active ? "text-green-600" : "text-gray-500"}`}>{item.active ? "Active" : "Inactive"}</span>
                        </button>
                        <span className="ml-auto md:hidden">
                          <RowActions item={item} busy={busyId === item.id} onEdit={() => setDialog({ item })} onDelete={() => void remove(item)} />
                        </span>
                      </div>
                    </td>
                    <td className="hidden px-5 py-2.5 text-right md:table-cell">
                      <RowActions item={item} busy={busyId === item.id} onEdit={() => setDialog({ item })} onDelete={() => void remove(item)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      {dialog && (
        <FoodItemDialog
          item={dialog.item}
          onClose={() => {
            setDialog(null);
            void load(); // a food added before its picture failed to upload
          }}
          onSaved={(message) => {
            setDialog(null);
            push(message, "success");
            void load();
          }}
        />
      )}
    </div>
  );
}

function RowActions({ item, busy, onEdit, onDelete }: { item: FoodMenuItem; busy: boolean; onEdit: () => void; onDelete: () => void }) {
  return (
    <span className="inline-flex gap-1">
      <Button variant="ghost" className="px-2 py-1.5 hover:text-violet-700" disabled={busy} onClick={onEdit} aria-label={`Edit ${item.name}`} title="Edit">
        <Pencil className="h-4 w-4" />
      </Button>
      <Button variant="ghost" className="px-2 py-1.5 hover:text-red-600" disabled={busy} onClick={onDelete} aria-label={`Delete ${item.name}`} title="Delete">
        <Trash2 className="h-4 w-4" />
      </Button>
    </span>
  );
}
