import { useEffect, useRef, useState } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useBusiness } from "@/lib/business";
import { Printout } from "./shared";

/** Logo, name and contact details, at the top of everything printed on a full page. */
export function Letterhead({ title, subtitle }: { title: string; subtitle?: string }) {
  const { business: b, t, date } = useBusiness();
  const address = [b.address, b.city, b.postalCode, b.country].filter(Boolean).join(", ");
  const contact = [b.phone && `${t("Phone")}: ${b.phone}`, b.email, b.website, b.taxId && `${t("Tax ID")}: ${b.taxId}`].filter(Boolean).join("  ·  ");
  return (
    <header className="mb-4 border-b-2 border-[#000] pb-3 text-center">
      {b.logoUrl && <img src={b.logoUrl} alt="" className="mx-auto mb-1 max-h-20 max-w-[50%] object-contain" />}
      <h1 className="text-2xl font-bold">{b.name}</h1>
      {address && <p>{address}</p>}
      {contact && <p>{contact}</p>}
      <p className="mt-2 text-base font-bold uppercase tracking-wide">{title}</p>
      {subtitle && <p>{subtitle}</p>}
      <p className="text-[10px]">{t("Printed")}: {date(new Date().toISOString(), true)}</p>
    </header>
  );
}

export interface PrintSection {
  heading?: string;
  head: string[];
  rows: (string | number)[][];
  /** Which columns hold figures, to line them up on the right. */
  figures?: number[];
}

/** Prints tables as a document. It is put together only when asked for, so nothing else prints with it. */
export function PrintButton({ title, subtitle, sections, disabled }: { title: string; subtitle?: string; sections: () => PrintSection[]; disabled?: boolean }) {
  const { t } = useBusiness();
  const [printing, setPrinting] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!printing) return;
    // The logo has to be there before the print dialog takes its picture of the page.
    const images = [...(sheet.current?.querySelectorAll("img") ?? [])];
    void Promise.all(images.map((i) => i.decode().catch(() => undefined))).then(() => {
      window.print();
      setPrinting(false);
    });
  }, [printing]);
  return (
    <>
      <Button variant="secondary" disabled={disabled || printing} onClick={() => setPrinting(true)}>
        <Printer className="h-4 w-4" /> {t("Print / PDF")}
      </Button>
      {printing && (
        <Printout>
          <div ref={sheet} className="report-sheet bg-[#fff] text-[11px] text-[#000]">
            <Letterhead title={title} subtitle={subtitle} />
            {sections().map((s, n) => (
              <section key={n} className="mb-5">
                {s.heading && <h2 className="mb-1 text-sm font-bold">{s.heading}</h2>}
                <table className="w-full border-collapse">
                  {s.head.some(Boolean) && (
                    <thead>
                      <tr>{s.head.map((h, i) => <th key={i} className={`border border-[#999] px-1.5 py-1 ${s.figures?.includes(i) ? "text-right" : "text-left"}`}>{h}</th>)}</tr>
                    </thead>
                  )}
                  <tbody>
                    {s.rows.map((row, r) => (
                      <tr key={r} className="break-inside-avoid">
                        {row.map((cell, i) => <td key={i} className={`border border-[#999] px-1.5 py-0.5 ${s.figures?.includes(i) ? "text-right tabular-nums" : ""}`}>{cell}</td>)}
                      </tr>
                    ))}
                    {!s.rows.length && <tr><td colSpan={s.head.length} className="border border-[#999] px-1.5 py-1 text-center">{t("Nothing yet.")}</td></tr>}
                  </tbody>
                </table>
              </section>
            ))}
          </div>
        </Printout>
      )}
    </>
  );
}
