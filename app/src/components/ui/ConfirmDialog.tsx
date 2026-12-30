import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle } from "lucide-react";

export interface ConfirmOptions {
  title: string;
  /** Body text; may include emphasis (e.g. the item's name in bold). */
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Red, destructive styling for the confirm button (default true). */
  danger?: boolean;
}

interface Request extends ConfirmOptions {
  id: number;
  resolve: (ok: boolean) => void;
}

let show: ((req: Request) => void) | null = null;
let nextId = 1;

/**
 * Promise-based replacement for window.confirm(): resolves true when confirmed, false when
 * cancelled (Cancel, Escape, or a click outside). Needs <ConfirmHost /> mounted once.
 */
export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    if (!show) {
      // Host not mounted (shouldn't happen): fall back to the browser dialog.
      resolve(window.confirm(typeof options.message === "string" ? options.message : options.title));
      return;
    }
    show({ ...options, id: nextId++, resolve });
  });
}

/** Renders the active confirmation, above everything else (task modal, menus, toasts). */
export function ConfirmHost() {
  const [req, setReq] = useState<Request | null>(null);
  const queue = useRef<Request[]>([]);

  useEffect(() => {
    show = (r) => setReq((cur) => (cur ? (queue.current.push(r), cur) : r));
    return () => {
      show = null;
    };
  }, []);

  if (!req) return null;
  const finish = (ok: boolean) => {
    req.resolve(ok);
    setReq(queue.current.shift() ?? null);
  };
  return createPortal(<Dialog key={req.id} req={req} onDone={finish} />, document.body);
}

function Dialog({ req, onDone }: { req: Request; onDone: (ok: boolean) => void }) {
  const { title, message, confirmLabel = "Delete", cancelLabel = "Cancel", danger = true } = req;
  const confirmRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    confirmRef.current?.focus();
    // Capture phase on window: runs before the task modal's / popovers' own Escape handlers,
    // and stopping it there keeps them from also closing.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        done.current(false);
      } else if (e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        e.stopPropagation();
        // Enter activates the focused button (Cancel if the user tabbed to it), else confirms.
        done.current(document.activeElement !== cancelRef.current);
      } else if (e.key === "Tab") {
        // Keep focus inside the dialog: cycle between the two buttons.
        e.preventDefault();
        (document.activeElement === confirmRef.current ? cancelRef : confirmRef).current?.focus();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      previous?.focus?.();
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-[95] flex animate-[fade-in_120ms_ease-out] items-center justify-center bg-black/50 p-4"
      onMouseDown={(e) => {
        e.stopPropagation(); // don't let the task modal underneath treat this as an outside click
        if (e.target === e.currentTarget) onDone(false);
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-message"
        className="w-full max-w-sm animate-[dialog-in_140ms_cubic-bezier(0.2,0,0,1)] rounded-xl border border-gray-200 bg-surface p-5 shadow-2xl"
      >
        <div className="flex gap-3.5">
          {danger && (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-600">
              <AlertTriangle className="h-5 w-5" />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <h2 id="confirm-title" className="text-base font-semibold text-gray-900">
              {title}
            </h2>
            <p id="confirm-message" className="mt-1 break-words text-sm leading-relaxed text-gray-600">
              {message}
            </p>
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={() => onDone(false)}
            className="rounded-md border border-gray-200 bg-surface px-3.5 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
          >
            {cancelLabel}
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={() => onDone(true)}
            className={`rounded-md px-3.5 py-1.5 text-sm font-semibold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
              danger ? "bg-red-600 hover:bg-red-700 focus-visible:ring-red-400" : "bg-brand-600 hover:bg-brand-700 focus-visible:ring-brand-400"
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/** "Delete “Name”? This can't be undone." for a task. */
export const confirmDeleteTask = (title: string) =>
  confirmDialog({
    title: "Delete task",
    message: (
      <>
        Delete <span className="font-semibold text-gray-900">“{title}”</span>? This can't be undone.
      </>
    ),
    confirmLabel: "Delete",
  });
