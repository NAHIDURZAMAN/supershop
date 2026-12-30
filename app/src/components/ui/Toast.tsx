import { useCallback, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, X } from "lucide-react";

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

export type ToastTone = "error" | "success";

/** Minimal toasts (errors by default; pass "success" for confirmations): `const { toasts, push } = useToasts()` and render `{toasts}` once. */
export function useToasts(ttlMs = 5000) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const next = useRef(1);

  const dismiss = useCallback((id: number) => setItems((prev) => prev.filter((t) => t.id !== id)), []);
  const push = useCallback(
    (message: string, tone: ToastTone = "error") => {
      const id = next.current++;
      setItems((prev) => [...prev.slice(-2), { id, message, tone }]);
      window.setTimeout(() => dismiss(id), ttlMs);
    },
    [dismiss, ttlMs],
  );

  const clear = useCallback(() => setItems([]), []);

  const toasts = (
    <div className="pointer-events-none fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom))] left-1/2 md:bottom-4 z-[90] flex -translate-x-1/2 flex-col items-center gap-2" role="status" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className="pointer-events-auto flex items-center gap-2 rounded-lg bg-[#111827] px-3.5 py-2 text-sm text-white shadow-lg">
          {t.tone === "success" ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" /> : <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />}
          {t.message}
          <button onClick={() => dismiss(t.id)} aria-label="Dismiss" className="ml-1 rounded p-0.5 text-white/60 hover:text-white">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
  return { toasts, push, clear };
}
