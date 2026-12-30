import { createPortal } from "react-dom";
import { Printer } from "lucide-react";
import type { ReactNode } from "react";
import type { Sale } from "@/api";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useBusiness } from "@/lib/business";

const paperWidth = (mm: number) => (mm === 210 ? "180mm" : mm === 58 ? "48mm" : "72mm");

export interface Doc {
  title: string;
  number: string;
  when: string;
  meta: [string, string][];
  items: { name: string; quantity: number; unitPrice: number; discount: number; subtotal: number; serials?: string[]; warrantyUntil?: string | null }[];
  /** Label, value, and whether it stands out. */
  totals: [string, string, boolean?][];
}

/** A memo or quotation as printed, always black on white: a 58 or 80 mm roll, or A4. */
export function Paper({ doc }: { doc: Doc }) {
  const { business: b, t, money, number, date } = useBusiness();
  const payTo = b.paymentMethods.filter((m) => m.active && m.showOnReceipt && m.accountNo);
  const a4 = b.receiptWidth === 210;
  const row = (label: string, value: string, strong = false) => (
    <div key={label} className={`flex justify-between gap-3 ${strong ? "text-[1.25em] font-bold" : ""}`}>
      <span>{label}</span>
      <span className="text-right tabular-nums">{value}</span>
    </div>
  );
  return (
    <div style={{ width: paperWidth(b.receiptWidth), maxWidth: "100%" }} className={`mx-auto bg-[#fff] leading-snug text-[#000] ${a4 ? "p-6 text-[13px]" : b.receiptWidth === 58 ? "py-2 text-[10px]" : "py-2 text-[12px]"}`}>
      <div className="text-center">
        {b.logoUrl && <img src={b.logoUrl} alt="" className="mx-auto mb-1 max-h-16 max-w-[60%] object-contain" />}
        <p className="text-[1.4em] font-bold">{b.name}</p>
        {(b.address || b.city) && <p>{[b.address, b.city, b.postalCode].filter(Boolean).join(", ")}</p>}
        {b.phone && <p>{t("Phone")}: {b.phone}</p>}
        {b.email && <p>{b.email}</p>}
        {b.taxId && <p>{t("Tax ID")}: {b.taxId}</p>}
        <p className="mt-1 font-semibold">{doc.title}</p>
      </div>
      <div className="mt-1 border-t border-dashed border-[#000] pt-1">
        {row(doc.number, doc.when)}
        {doc.meta.map(([label, value]) => row(label, value))}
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
          {doc.items.map((item, i) => (
            <tr key={i} className="align-top">
              <td className="break-words py-0.5 pr-1">
                {item.name}
                <span className="block text-[0.9em]">
                  @ {money(item.unitPrice)}
                  {item.discount > 0 && ` · ${t("Discount")} ${money(item.discount)}`}
                </span>
                {!!item.serials?.length && <span className="block text-[0.9em]">{t("Serial")}: {item.serials.join(", ")}</span>}
                {item.warrantyUntil && <span className="block text-[0.9em]">{t("Warranty until")} {date(item.warrantyUntil)}</span>}
              </td>
              <td className="py-0.5 text-right tabular-nums">{number(item.quantity)}</td>
              <td className="py-0.5 pl-2 text-right tabular-nums">{money(item.subtotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-1 space-y-0.5">{doc.totals.map(([label, value, strong]) => row(label, value, strong))}</div>
      {payTo.length > 0 && (
        <div className="mt-2 border-t border-dashed border-[#000] pt-1 text-center">
          {payTo.map((m) => <p key={m.id}>{t(m.name)}: <b>{m.accountNo}</b></p>)}
        </div>
      )}
      {b.receiptFooter && <p className="mt-2 border-t border-dashed border-[#000] pt-1 text-center">{b.receiptFooter}</p>}
    </div>
  );
}

export function useSaleDoc(sale: Sale): Doc {
  const { business: b, t, money, date } = useBusiness();
  const meta: [string, string][] = [];
  if (b.receiptShowCashier) meta.push([t("Cashier"), sale.cashier]);
  if (sale.customerName || sale.customerPhone) meta.push([t("Customer"), [sale.customerName, sale.customerPhone].filter(Boolean).join(", ")]);
  if (sale.tableName) meta.push([t("Table"), sale.tableName]);
  if (sale.prescription) meta.push([t("Prescription"), sale.prescription]);
  const totals: Doc["totals"] = [];
  if (sale.discount > 0 || sale.tax > 0) totals.push([t("Subtotal"), money(sale.subtotal)]);
  if (sale.discount > 0) totals.push([t("Discount"), money(-sale.discount)]);
  if (sale.tax > 0 && !sale.taxInclusive) totals.push([`${sale.taxName} ${sale.taxRate}%`, money(sale.tax)]);
  totals.push([t("TOTAL"), money(sale.total), true]);
  if (sale.tax > 0 && sale.taxInclusive) totals.push([`${t("Includes")} ${sale.taxName} ${sale.taxRate}%`, money(sale.tax)]);
  if (sale.received > 0) totals.push([`${t("Paid")} (${sale.method.split(" + ").map(t).join(" + ")})`, money(sale.received)]);
  if (sale.change > 0) totals.push([t("Change"), money(sale.change)]);
  if (sale.due > 0) totals.push([t("Due"), money(sale.due), true]);
  const returned = sale.returns.reduce((s, r) => s + r.amount, 0);
  if (returned > 0) totals.push([t("Returned"), money(-returned)]);
  if (sale.pointsEarned) totals.push([t("Points earned"), String(sale.pointsEarned)]);
  if (sale.pointsUsed) totals.push([t("Points used"), String(sale.pointsUsed)]);
  return { title: `${b.receiptTitle}${sale.voidedAt ? ` — ${t("VOID")}` : ""}`, number: `${t("Memo")} #${sale.memoNo}`, when: date(sale.createdAt, true), meta, items: sale.items, totals };
}

/** A paper on screen with its Print button. The copy outside the app is the one that is printed. */
export function DocDialog({ doc, title, onClose, children }: { doc: Doc; title: string; onClose: () => void; children?: ReactNode }) {
  const { t, business } = useBusiness();
  return (
    <>
      <Modal
        open
        size={business.receiptWidth === 210 ? "xl" : "md"}
        title={title}
        onClose={onClose}
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            {children}
            <Button variant="secondary" onClick={onClose}>{t("Close")}</Button>
            <Button autoFocus onClick={() => window.print()}>
              <Printer className="h-4 w-4" /> {t("Print / PDF")}
            </Button>
          </div>
        }
      >
        <div className="overflow-x-auto rounded-lg border border-gray-200 bg-[#fff] px-2">
          <Paper doc={doc} />
        </div>
      </Modal>
      {createPortal(
        <div className="print-only">
          <Paper doc={doc} />
        </div>,
        document.body,
      )}
    </>
  );
}

export function MemoDialog({ sale, title, onClose, children }: { sale: Sale; title?: string; onClose: () => void; children?: ReactNode }) {
  const { t } = useBusiness();
  const doc = useSaleDoc(sale);
  return (
    <DocDialog doc={doc} title={title ?? `${t("Memo")} #${sale.memoNo}`} onClose={onClose}>
      {children}
    </DocDialog>
  );
}
