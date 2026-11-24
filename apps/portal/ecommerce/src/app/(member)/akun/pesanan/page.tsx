import { PesananListPanel } from "@/modules/shop/components/pesanan/pesanan-list-panel";

export const metadata = { title: "Pesanan Saya" };

export default function PesananPage() {
  return (
    <div className="space-y-5">
      <h1 className="text-xl font-black text-slate-900">Pesanan Saya</h1>
      <PesananListPanel />
    </div>
  );
}
