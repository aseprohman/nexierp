import { Suspense } from "react";

import { Skeleton } from "@/components/ui/kosong";
import { PanelAktivasi } from "@/modules/shop/components/auth/panel-aktivasi";

export const metadata = { title: "Aktivasi Akun" };

export default function AktivasiPage() {
  return (
    <div className="mx-auto max-w-md py-6">
      <div className="rounded-2xl bg-white p-6 ring-1 ring-slate-200 sm:p-8">
        <h1 className="text-xl font-black text-slate-900">Aktivasi akun member</h1>
        <p className="mb-6 mt-1 text-sm text-slate-500">
          Konfirmasi tautan aktivasi dari email pendaftaran Anda.
        </p>
        <Suspense fallback={<Skeleton className="h-56 w-full" />}>
          <PanelAktivasi />
        </Suspense>
      </div>
    </div>
  );
}
