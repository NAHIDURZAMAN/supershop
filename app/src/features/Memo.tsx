import { createPortal } from "react-dom";
import { Printer } from "lucide-react";
import type { ReactNode } from "react";
import type { Sale } from "@/api";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useBusiness } from "@/lib/business";

/** The memo as printed, always black on white: a 58 or 80 mm roll, or A4. */
function Paper({ sale }: { sale: Sale }) {
  const { business: b, t, money, date } = useBusiness();
  const a4 = b.receiptWidth === 210;
  const width = a4 ? "180mm" : b.receiptWidth === 58 ? "48mm" : "72mm";
  const row = (label: string, value: string, strong = false) => (
    <div className={`flex justify-between gap-3 ${strong ? "text-[1.25em] font-bold" : ""}`}>
      <span>{label}</span>
      <span className="text-right tabular-nums">{value}</span>
    </div>
  );
  return (
    <div style={{ width, maxWidth: "100%" }} className={`mx-auto bg-[#fff] leading-snug text-[#000] ${a4 ? "p-6 text-[13px]" : b.receiptWidth === 58 ? "py-2 text-[10px]" : "py-2 text-[12px]"}`}>
      <div className="text-center">
        {b.logoUrl && <img src={b.logoUrl} alt="" className="mx-auto mb-1 max-h-16 max-w-[60%] object-contain" />}
        <p className="text-[1.4em] font-bold">{b.name}</p>
        {(b.address || b.city) && <p>{[b.address, b.city, b.postalCode].filter(Boolean).join(", ")}</p>}
        {b.phone && <p>{t("Phone")}: {b.phone}</p>}
        {b.email && <p>{b.email}</p>}
        {b.taxId && <p>{t("Tax ID")}: {b.taxId}</p>}
        <p className="mt-1 font-semibold">
          {b.receiptTitle}
          {sale.voidedAt ? ` — ${t("VOID")}` : ""}
        </p>
      </div>
      <div className="mt-1 border-t border-dashed border-[#000] pt-1">
        {row(`${t("Memo")} #${sale.memoNo}`, date(sale.createdAt, true))}
        {b.receiptShowCashier && row(t("Cashier"), sale.cashier)}
        {(sale.customerName || sale.customerPhone) && row(t("Customer"), [sale.customerName, sale.customerPhone].filter(Boolean).join(", "))}
      </div>
      <table className="mt-1 w-full border-y border-dashed border-[#000]">
        <thead>
          <tr className="border-b border-dashed border-[#000] text-left">
            <th className="py-1">{t("Item")}</th>
            <th className="py-1 text-right">{t("Qty")}</th>
            <th className="py-1 text-right">{t("Amount")}</th>
          </tr>
        </thead>
        <tbody>
          {sale.items.map((item, i) => (
            <tr key={i} className="align-top">
              <td className="break-words py-0.5 pr-1">
                {item.name}
                <span className="block text-[0.9em]">@ {money(item.unitPrice)}</span>
              </td>
              <td className="py-0.5 text-right tabular-nums">{item.quantity}</td>
              <td className="py-0.5 pl-2 text-right tabular-nums">{money(item.subtotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-1 space-y-0.5">
        {(sale.discount > 0 || sale.tax > 0) && row(t("Subtotal"), money(sale.subtotal))}
        {sale.discount > 0 && row(t("Discount"), money(-sale.discount))}
        {sale.tax > 0 && !sale.taxInclusive && row(`${sale.taxName} ${sale.taxRate}%`, money(sale.tax))}
        {row(t("TOTAL"), money(sale.total), true)}
        {sale.tax > 0 && sale.taxInclusive && row(`${t("Includes")} ${sale.taxName} ${sale.taxRate}%`, money(sale.tax))}
        {row(`${t("Paid")} (${sale.method})`, money(sale.received))}
        {sale.change > 0 && row(t("Change"), money(sale.change))}
      </div>
      {b.receiptFooter && <p className="mt-2 border-t border-dashed border-[#000] pt-1 text-center">{b.receiptFooter}</p>}
    </div>
  );
}

/** A memo on screen with its Print button. The copy outside the app is the one that is printed. */
export function MemoDialog({ sale, title, onClose, children }: { sale: Sale; title?: string; onClose: () => void; children?: ReactNode }) {
  const { t, business } = useBusiness();
  return (
    <>
      <Modal
        open
        size={business.receiptWidth === 210 ? "xl" : "md"}
        title={title ?? `${t("Memo")} #${sale.memoNo}`}
        onClose={onClose}
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            {children}
            <Button variant="secondary" onClick={onClose}>
              {t("Close")}
            </Button>
            <Button autoFocus onClick={() => window.print()}>
              <Printer className="h-4 w-4" /> {t("Print memo")}
            </Button>
          </div>
        }
      >
        <div className="overflow-x-auto rounded-md border border-gray-200 bg-[#fff]">
          <Paper sale={sale} />
        </div>
      </Modal>
      {createPortal(
        <div className="print-only">
          <Paper sale={sale} />
        </div>,
        document.body,
      )}
    </>
  );
}
