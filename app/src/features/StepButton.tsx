import type { ReactNode } from "react";

/** The small square − and + buttons; bigger on touch screens. */
export function StepButton({ label, disabled, onClick, children }: { label: string; disabled: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="flex h-8 w-8 shrink-0 touch-manipulation items-center justify-center rounded-md border border-gray-200 bg-gray-100 text-gray-800 hover:border-violet-300 hover:bg-violet-100 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-gray-200 disabled:hover:bg-gray-100 [@media(pointer:coarse)]:h-9 [@media(pointer:coarse)]:w-9"
    >
      {children}
    </button>
  );
}
