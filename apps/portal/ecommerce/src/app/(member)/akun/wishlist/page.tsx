import { WishlistGrid } from "@/modules/shop/components/member/wishlist-grid";

export const metadata = { title: "Wishlist" };

export default function WishlistPage() {
  return (
    <div className="space-y-5">
      <h1 className="text-xl font-black text-slate-900">Wishlist</h1>
      <WishlistGrid />
    </div>
  );
}
