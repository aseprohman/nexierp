import { Suspense } from "react";

import { Skeleton } from "@/components/ui/kosong";
import { BannerAktivasi } from "@/modules/shop/components/auth/banner-aktivasi";
import { FormMasuk } from "@/modules/shop/components/auth/form-masuk";

export const metadata = { title: "Masuk" };

export default function MasukPage() {
  return (
    <div className="mx-auto max-w-md py-6">
      <div className="rounded-2xl bg-white p-6 ring-1 ring-slate-200 sm:p-8">
        <h1 className="text-xl font-black text-slate-900">Masuk ke akun</h1>
        <p className="mb-6 mt-1 text-sm text-slate-500">
          Selamat datang kembali — masuk untuk melanjutkan belanja.
        </p>
        <Suspense fallback={null}>
          <BannerAktivasi />
        </Suspense>
        <Suspense fallback={<Skeleton className="h-72 w-full" />}>
          <FormMasuk />
        </Suspense>
      </div>
    </div>
  );
}
