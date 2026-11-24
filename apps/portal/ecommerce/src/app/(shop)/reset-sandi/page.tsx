import { Suspense } from "react";

import { Skeleton } from "@/components/ui/kosong";
import { FormResetSandi } from "@/modules/shop/components/auth/form-reset-sandi";

export const metadata = { title: "Reset Sandi" };

export default function ResetSandiPage() {
  return (
    <div className="mx-auto max-w-md py-6">
      <div className="rounded-2xl bg-white p-6 ring-1 ring-slate-200 sm:p-8">
        <h1 className="text-xl font-black text-slate-900">Reset sandi</h1>
        <p className="mb-6 mt-1 text-sm text-slate-500">
          Tempel token dari email dan buat sandi baru.
        </p>
        <Suspense fallback={<Skeleton className="h-72 w-full" />}>
          <FormResetSandi />
        </Suspense>
      </div>
    </div>
  );
}
