import { AlamatManager } from "@/modules/shop/components/member/alamat-manager";

export const metadata = { title: "Alamat Pengiriman" };

export default function AlamatPage() {
  return (
    <div className="space-y-5">
      <h1 className="text-xl font-black text-slate-900">Alamat Pengiriman</h1>
      <AlamatManager />
    </div>
  );
}
