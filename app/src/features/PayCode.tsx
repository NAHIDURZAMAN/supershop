import { useEffect, useState } from "react";
import { Copy, Check } from "lucide-react";
import QRCode from "qrcode";
import type { PaymentMethod } from "@/api";
import { useBusiness } from "@/lib/business";

/**
 * The shop's own QR picture (from bKash, Nagad or a bank app) when one was uploaded;
 * otherwise a QR that holds just the number, so it can be scanned instead of typed.
 */
export function QrImage({ method, className = "" }: { method: PaymentMethod; className?: string }) {
  const [made, setMade] = useState("");
  useEffect(() => {
    if (method.qrUrl || !method.accountNo) return setMade("");
    void QRCode.toDataURL(method.accountNo, { margin: 1, width: 480 }).then(setMade);
  }, [method.qrUrl, method.accountNo]);
  const src = method.qrUrl ?? made;
  return src ? <img src={src} alt={`QR ${method.name}`} className={`bg-[#fff] object-contain ${className}`} /> : null;
}

export const hasPayCode = (m: PaymentMethod) => !!(m.accountNo || m.qrUrl);

export function CopyNumber({ value }: { value: string }) {
  const { t } = useBusiness();
  const [copied, setCopied] = useState(false);
  // Browsers only allow copying over HTTPS or on this computer.
  if (!navigator.clipboard) return null;
  return (
    <button type="button" className="rounded p-1 text-gray-400 hover:text-brand-600" aria-label={t("Copy number")} title={t("Copy number")} onClick={() => void navigator.clipboard.writeText(value).then(() => setCopied(true))}>
      {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
    </button>
  );
}

/** What the customer needs to pay by this method. */
export function PayCode({ method }: { method: PaymentMethod }) {
  const { t } = useBusiness();
  if (!hasPayCode(method)) return null;
  return (
    <div className="flex items-center gap-4 rounded-xl border border-brand-200 bg-brand-50/60 p-3">
      <QrImage method={method} className="h-32 w-32 shrink-0 rounded-lg p-1" />
      <div className="min-w-0">
        <p className="text-xs font-medium text-gray-500">{t(method.name)}{method.accountName && ` · ${method.accountName}`}</p>
        {method.accountNo && <p className="flex items-center gap-1 break-all text-xl font-bold tabular-nums text-gray-900">{method.accountNo} <CopyNumber value={method.accountNo} /></p>}
        {method.instructions && <p className="text-sm text-gray-600">{method.instructions}</p>}
      </div>
    </div>
  );
}
