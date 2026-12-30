import { createPortal } from "react-dom";
import { Printer } from "lucide-react";
import { METHODS, type Sale, type Shop } from "@/api";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { formatBdt } from "./calc";

const when = (at: string) =>
  new Date(at).toLocaleString("en-GB", { timeZone: "Asia/Dhaka", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true });

/** The cash memo as it goes on 80 mm paper: always black on white. */
function Paper({ sale, shop }: { sale: Sale; shop: Shop }) {
  const row = (label: string, value: string, strong = false) => (
    <div className={`flex justify-between gap-3 ${strong ? "text-[15px] font-bold" : ""}`}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
  return (
    <div className="mx-auto w-[72mm] bg-[#fff] py-2 text-[12px] leading-snug text-[#000]">
      <div className="text-center">
        <p className="text-[17px] font-bold">{shop.name}</p>
        {shop.address && <p>{shop.address}</p>}
        {shop.phone && <p>Phone: {shop.phone}</p>}
        <p className="mt-1 font-semibold">CASH MEMO{sale.voidedAt ? " — VOID" : ""}</p>
      </div>
      <div className="mt-1 border-t border-dashed border-[#000] pt-1">
        {row(`Memo #${sale.memoNo}`, when(sale.createdAt))}
        {row("Cashier", sale.cashier)}
        {(sale.customerName || sale.customerPhone) && row("Customer", [sale.customerName, sale.customerPhone].filter(Boolean).join(", "))}
      </div>
      <table className="mt-1 w-full border-y border-dashed border-[#000]">
        <thead>
          <tr className="border-b border-dashed border-[#000] text-left">
            <th className="py-1">Item</th>
            <th className="py-1 text-right">Qty</th>
            <th className="py-1 text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {sale.items.map((item, i) => (
            <tr key={i} className="align-top">
              <td className="py-0.5 pr-1">
                <span lang="bn">{item.name}</span>
                <span className="block text-[11px]">@ {formatBdt(item.unitPrice)}</span>
              </td>
              <td className="py-0.5 text-right tabular-nums">{item.quantity}</td>
              <td className="py-0.5 pl-2 text-right tabular-nums">{formatBdt(item.subtotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-1 space-y-0.5">
        {sale.discount > 0 && row("Subtotal", formatBdt(sale.subtotal))}
        {sale.discount > 0 && row("Discount", `− ${formatBdt(sale.discount)}`)}
        {row("TOTAL", formatBdt(sale.total), true)}
        {row(`Paid (${METHODS[sale.method]})`, formatBdt(sale.received))}
        {sale.change > 0 && row("Change", formatBdt(sale.change))}
      </div>
      {shop.footer && <p className="mt-2 border-t border-dashed border-[#000] pt-1 text-center">{shop.footer}</p>}
    </div>
  );
}

/** A memo on screen, with its Print button. The copy outside the app is the one that is printed. */
export function MemoDialog({ sale, shop, title, onClose, children }: { sale: Sale; shop: Shop; title?: string; onClose: () => void; children?: React.ReactNode }) {
  return (
    <>
      <Modal
        open
        title={title ?? `Memo #${sale.memoNo}`}
        onClose={onClose}
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            {children}
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
            <Button autoFocus onClick={() => window.print()}>
              <Printer className="h-4 w-4" /> Print memo
            </Button>
          </div>
        }
      >
        <div className="rounded-md border border-gray-200 bg-[#fff]">
          <Paper sale={sale} shop={shop} />
        </div>
      </Modal>
      {createPortal(
        <div className="print-only">
          <Paper sale={sale} shop={shop} />
        </div>,
        document.body,
      )}
    </>
  );
}
