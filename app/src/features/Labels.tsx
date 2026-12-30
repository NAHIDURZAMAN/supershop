import { useEffect, useRef, useState } from "react";
import { Printer } from "lucide-react";
import JsBarcode from "jsbarcode";
import type { Product } from "@/api";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useBusiness } from "@/lib/business";
import { Printout } from "./shared";

function Bars({ code }: { code: string }) {
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (svg.current) JsBarcode(svg.current, code, { format: "CODE128", height: 34, width: 1.4, fontSize: 11, margin: 0 });
  }, [code]);
  return <svg ref={svg} className="max-w-full" />;
}

/** Barcode stickers. A barcode is made from the SKU when a product has none of its own. */
export function LabelsDialog({ products, nameOf, onClose }: { products: Product[]; nameOf: (p: Product) => string; onClose: () => void }) {
  const { business, t, money } = useBusiness();
  const printable = products.filter((p) => (p.barcode || p.sku) && /^[\x20-\x7e]+$/.test(p.barcode || p.sku));
  const [copies, setCopies] = useState<Record<string, string>>({});
  const labels = printable.flatMap((p) => Array.from({ length: Math.min(Number(copies[p.id]) || 0, 200) }, (_, i) => ({ p, i })));
  const sheet = (
    <div className="flex flex-wrap gap-[2mm] bg-[#fff] p-[3mm] text-[#000]">
      {labels.map(({ p, i }) => (
        <div key={`${p.id}-${i}`} className="flex w-[48mm] break-inside-avoid flex-col items-center overflow-hidden p-[1mm] text-center text-[10px] leading-tight">
          <span className="w-full truncate font-semibold">{business.name}</span>
          <span className="w-full truncate">{nameOf(p)} · {money(p.unitPrice)}</span>
          <Bars code={p.barcode || p.sku} />
        </div>
      ))}
    </div>
  );
  return (
    <>
      <Modal open size="lg" title={t("Barcode labels")} onClose={onClose} footer={<div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>{t("Close")}</Button><Button disabled={!labels.length} onClick={() => window.print()}><Printer className="h-4 w-4" /> {t("Print")} ({labels.length})</Button></div>}>
        {!printable.length ? (
          <p className="text-sm text-gray-600">{t("Give products a barcode or SKU first.")}</p>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-gray-600">{t("How many labels of each?")}</p>
            <ul className="divide-y divide-gray-100">
              {printable.map((p) => (
                <li key={p.id} className="flex items-center gap-3 py-1.5 text-sm">
                  <span className="min-w-0 flex-1">{nameOf(p)} <span className="text-gray-400">{p.barcode || p.sku}</span></span>
                  <input className="control !w-20 !py-1 text-right" inputMode="numeric" placeholder="0" aria-label={nameOf(p)} value={copies[p.id] ?? ""} onChange={(e) => setCopies({ ...copies, [p.id]: e.target.value })} />
                </li>
              ))}
            </ul>
            {labels.length > 0 && <div className="overflow-x-auto rounded-lg border border-gray-200">{sheet}</div>}
          </div>
        )}
      </Modal>
      <Printout>{sheet}</Printout>
    </>
  );
}
