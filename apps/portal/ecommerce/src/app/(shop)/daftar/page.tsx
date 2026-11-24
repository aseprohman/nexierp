import { FormDaftar } from "@/modules/shop/components/auth/form-daftar";

export const metadata = { title: "Daftar Member" };

export default function DaftarPage() {
  return (
    <div className="mx-auto max-w-md py-6">
      <div className="rounded-2xl bg-white p-6 ring-1 ring-slate-200 sm:p-8">
        <h1 className="text-xl font-black text-slate-900">Buat akun member</h1>
        <p className="mb-6 mt-1 text-sm text-slate-500">
          Kumpulkan poin, simpan alamat, dan lacak pesanan dengan mudah.
        </p>
        <FormDaftar />
      </div>
    </div>
  );
}
