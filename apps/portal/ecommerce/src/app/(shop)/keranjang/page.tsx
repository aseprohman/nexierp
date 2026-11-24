import { KeranjangPanel } from "@/modules/shop/components/keranjang/keranjang-panel";

export const metadata = { title: "Keranjang" };

export default function KeranjangPage() {
  return (
    <div className="space-y-5">
      <h1 className="text-xl font-black text-slate-900">Keranjang Belanja</h1>
      <KeranjangPanel />
    </div>
  );
}
