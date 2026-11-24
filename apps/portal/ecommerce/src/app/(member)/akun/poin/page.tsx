import { PoinList } from "@/modules/shop/components/member/poin-list";

export const metadata = { title: "Poin Loyalitas" };

export default function PoinPage() {
  return (
    <div className="space-y-5">
      <h1 className="text-xl font-black text-slate-900">Poin Loyalitas</h1>
      <PoinList />
    </div>
  );
}
