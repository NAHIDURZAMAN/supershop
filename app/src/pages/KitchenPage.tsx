import { useEffect } from "react";
import { Check, ChefHat, Utensils } from "lucide-react";
import { api, type Ticket } from "@/api";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/kit";
import { Page } from "@/features/shared";
import { useBusiness } from "@/lib/business";
import { useLoad } from "@/lib/hooks";

/** Orders waiting in the kitchen, oldest first. Refreshes by itself. */
export function KitchenPage() {
  const { t, number, date } = useBusiness();
  const { data, error, reload } = useLoad(() => api.kitchen(), []);
  useEffect(() => {
    const timer = window.setInterval(() => void reload(), 10_000);
    return () => window.clearInterval(timer);
  }, [reload]);
  const move = async (ticket: Ticket, status: Ticket["status"]) => {
    await api.ticketStatus(ticket.id, status);
    await reload();
  };
  return (
    <Page error={error} loading={!data}>
      {data?.length === 0 && (
        <div className="card flex flex-col items-center gap-3 py-16 text-sm text-gray-500">
          <ChefHat className="h-12 w-12 text-gray-300" />
          {t("No orders waiting.")}
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {data?.map((ticket) => (
          <div key={ticket.id} className={`card flex flex-col gap-3 p-4 ${ticket.status === "ready" ? "!border-[#16a34a]" : ""}`}>
            <div className="flex items-center justify-between">
              <p className="text-lg font-bold text-gray-900">{ticket.tableName ? `${t("Table")} ${ticket.tableName}` : t("Takeaway")}</p>
              <Badge tone={ticket.status === "ready" ? "green" : "amber"}>{ticket.status === "ready" ? t("Ready") : t("Cooking")}</Badge>
            </div>
            <ul className="flex-1 space-y-1">
              {ticket.items.map((item, i) => (
                <li key={i} className="flex gap-2 text-gray-800"><b className="tabular-nums">{number(item.quantity)} ×</b> {item.name}</li>
              ))}
            </ul>
            <p className="text-xs text-gray-500">{date(ticket.createdAt, true)} · {ticket.userName}</p>
            {ticket.status === "new" ? (
              <Button onClick={() => void move(ticket, "ready")}><Check className="h-4 w-4" /> {t("Ready")}</Button>
            ) : (
              <Button variant="secondary" onClick={() => void move(ticket, "served")}><Utensils className="h-4 w-4" /> {t("Served")}</Button>
            )}
          </div>
        ))}
      </div>
    </Page>
  );
}
