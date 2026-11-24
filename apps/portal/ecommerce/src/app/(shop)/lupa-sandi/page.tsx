import { FormLupaSandi } from "@/modules/shop/components/auth/form-lupa-sandi";

export const metadata = { title: "Lupa Sandi" };

export default function LupaSandiPage() {
  return (
    <div className="mx-auto max-w-md py-6">
      <div className="rounded-2xl bg-white p-6 ring-1 ring-slate-200 sm:p-8">
        <h1 className="text-xl font-black text-slate-900">Lupa sandi</h1>
        <p className="mb-6 mt-1 text-sm text-slate-500">
          Masukkan email terdaftar — kami kirim tautan reset sandi.
        </p>
        <FormLupaSandi />
      </div>
    </div>
  );
}
