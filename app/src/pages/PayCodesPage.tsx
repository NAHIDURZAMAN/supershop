import { Link } from "react-router-dom";
import { Printer, QrCode } from "lucide-react";
import type { User } from "@/api";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/kit";
import { Letterhead } from "@/features/Print";
import { CopyNumber, hasPayCode, QrImage } from "@/features/PayCode";
import { Page, Printout } from "@/features/shared";
import { useBusiness } from "@/lib/business";

/** All the shop's payment numbers and QR codes, to show a customer or print for the counter. */
export function PayCodesPage({ user }: { user: User }) {
  const { business, t } = useBusiness();
  const methods = business.paymentMethods.filter((m) => m.active && hasPayCode(m));
  return (
    <Page>
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-sm text-gray-600">{t("Customers scan or send to these, then give you the transaction number.")}</p>
        {user.permissions.includes("settings.manage") && <Link to="/settings?tab=payments" className="text-sm font-semibold text-brand-600">{t("Add or change numbers")}</Link>}
        {!!methods.length && <Button variant="secondary" onClick={() => window.print()}><Printer className="h-4 w-4" /> {t("Print poster")}</Button>}
      </div>
      {!methods.length && (
        <div className="card flex flex-col items-center gap-3 px-4 py-16 text-center">
          <QrCode className="h-12 w-12 text-gray-300" />
          <p className="max-w-md text-sm text-gray-600">{t("No payment numbers yet. Add your bKash, Nagad or bank number and QR code under Settings, Payments.")}</p>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {methods.map((m) => (
          <div key={m.id} className="card flex flex-col items-center gap-3 p-5 text-center">
            <Badge tone="brand">{t(m.name)}</Badge>
            <QrImage method={m} className="h-56 w-56 rounded-xl border border-gray-200 p-2" />
            {m.accountNo && <p className="flex items-center gap-1 break-all text-2xl font-extrabold tabular-nums text-gray-900">{m.accountNo} <CopyNumber value={m.accountNo} /></p>}
            {m.accountName && <p className="text-sm font-medium text-gray-700">{m.accountName}</p>}
            {m.instructions && <p className="text-sm text-gray-500">{m.instructions}</p>}
          </div>
        ))}
      </div>
      <Printout>
        <div className="report-sheet bg-[#fff] text-center text-[#000]">
          <Letterhead title={t("Payment QR")} />
          <div className="grid grid-cols-2 gap-8">
            {methods.map((m) => (
              <div key={m.id} className="flex break-inside-avoid flex-col items-center gap-1 border border-[#000] p-4">
                <p className="text-xl font-bold">{t(m.name)}</p>
                <QrImage method={m} className="h-48 w-48" />
                <p className="text-2xl font-bold">{m.accountNo}</p>
                <p>{m.accountName}</p>
                <p className="text-sm">{m.instructions}</p>
              </div>
            ))}
          </div>
        </div>
      </Printout>
    </Page>
  );
}
