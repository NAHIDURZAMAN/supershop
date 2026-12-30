import { useEffect, useState } from "react";
import { CloudOff, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { confirmDialog } from "@/components/ui/ConfirmDialog";
import { useBusiness } from "@/lib/business";
import { discardSale, sendWaiting, waiting } from "@/lib/offline";

/** Shows sales that have not reached the server yet, and keeps trying to send them. */
export function WaitingSales() {
  const { t, money, date } = useBusiness();
  const [list, setList] = useState(waiting);
  useEffect(() => {
    const read = () => setList(waiting());
    const send = () => void sendWaiting();
    window.addEventListener("offline-sales", read);
    window.addEventListener("online", send);
    const timer = window.setInterval(send, 20_000);
    send();
    return () => {
      window.removeEventListener("offline-sales", read);
      window.removeEventListener("online", send);
      window.clearInterval(timer);
    };
  }, []);
  if (!list.length) return null;
  return (
    <div role="status" className="space-y-1 border-b border-[#d97706]/40 bg-[#d97706]/15 px-4 py-2 text-sm text-gray-900">
      <div className="flex flex-wrap items-center gap-2">
        <CloudOff className="h-4 w-4" />
        <b className="mr-auto">{t("Sales waiting to be sent")}: {list.length} · {money(list.reduce((s, w) => s + w.total, 0))}</b>
        <Button variant="secondary" className="!py-1" onClick={() => void sendWaiting(true)}><RefreshCw className="h-3.5 w-3.5" /> {t("Send now")}</Button>
      </div>
      {list.filter((w) => w.error).map((w) => (
        <div key={w.sale.clientKey} className="flex flex-wrap items-center gap-2">
          <span className="mr-auto">{date(w.sale.soldAt!, true)} · {money(w.total)}: {w.error}</span>
          <button type="button" className="font-semibold text-[#dc2626]" onClick={async () => {
            if (await confirmDialog({ title: t("Discard this sale?"), message: t("It will not be recorded. Enter it again by hand if the goods were sold."), confirmLabel: t("Discard"), cancelLabel: t("Cancel") })) discardSale(w.sale.clientKey);
          }}>{t("Discard")}</button>
        </div>
      ))}
    </div>
  );
}
