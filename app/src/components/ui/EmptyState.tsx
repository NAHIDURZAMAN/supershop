import type { ReactNode } from "react";

export function EmptyState({ icon, title, action }: { icon: ReactNode; title: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-gray-300 bg-surface py-14 text-center">
      <div className="text-gray-400">{icon}</div>
      <p className="text-sm text-gray-600">{title}</p>
      {action}
    </div>
  );
}
