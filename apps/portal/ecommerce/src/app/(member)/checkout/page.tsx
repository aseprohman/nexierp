import { CheckoutView } from "@/modules/shop/components/checkout/checkout-view";

export const metadata = { title: "Checkout" };

export default function CheckoutPage() {
  return (
    <div className="space-y-5">
      <h1 className="text-xl font-black text-slate-900">Checkout</h1>
      <CheckoutView />
    </div>
  );
}
