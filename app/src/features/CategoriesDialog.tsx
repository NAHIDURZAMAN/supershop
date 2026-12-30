import { useState, type FormEvent } from "react";
import { Check, Trash2 } from "lucide-react";
import { api } from "@/api";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { confirmDialog } from "@/components/ui/ConfirmDialog";
import { Modal } from "@/components/ui/Modal";
import { useBusiness } from "@/lib/business";
import { errorMessage } from "@/lib/errors";

const INPUT = "min-w-0 flex-1 rounded-md border border-gray-300 bg-surface px-3 py-1.5 text-sm text-gray-900";

export function CategoriesDialog({ onClose }: { onClose: () => void }) {
  const { business, reload, t } = useBusiness();
  const [name, setName] = useState("");
  const [names, setNames] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<unknown>) => {
    try {
      await action();
      await reload();
      setError(null);
      return true;
    } catch (err) {
      setError(errorMessage(err));
      return false;
    }
  };
  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (name.trim() && (await run(() => api.addCategory(name)))) setName("");
  };

  return (
    <Modal open title={t("Categories")} onClose={onClose}>
      <div className="space-y-3">
        <Alert message={error} />
        {business.categories.map((c) => (
          <div key={c.id} className="flex gap-2">
            <input className={INPUT} aria-label={c.name} maxLength={40} value={names[c.id] ?? c.name} onChange={(e) => setNames({ ...names, [c.id]: e.target.value })} />
            <Button variant="secondary" aria-label={`${t("Save")} ${c.name}`} disabled={(names[c.id] ?? c.name) === c.name} onClick={() => void run(() => api.renameCategory(c.id, names[c.id]))}>
              <Check className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              aria-label={`${t("Delete")} ${c.name}`}
              onClick={async () => {
                const sure = await confirmDialog({ title: c.name, message: t("Delete this category? Its products stay, without a category."), confirmLabel: t("Delete"), cancelLabel: t("Cancel") });
                if (sure) await run(() => api.removeCategory(c.id));
              }}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
        <form onSubmit={add} className="flex gap-2 border-t border-gray-200 pt-3">
          <input className={INPUT} placeholder={t("Add category")} aria-label={t("Add category")} maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
          <Button type="submit">{t("Add")}</Button>
        </form>
      </div>
    </Modal>
  );
}
