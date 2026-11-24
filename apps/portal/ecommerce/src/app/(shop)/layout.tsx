/**
 * Layout (shop) — navbar store + footer (kategori dari server, G-16: tanpa
 * data palsu bila API belum jalan). Semua halaman publik + keranjang + auth.
 */

import { Footer } from "@/modules/shop/components/layout/footer";
import { Navbar } from "@/modules/shop/components/layout/navbar";
import { StorefrontSync } from "@/modules/shop/components/layout/storefront-sync";
import { ambilKategori } from "@/lib/storefront";

export default async function ShopLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const kategori = await ambilKategori();

  return (
    <div className="flex min-h-screen flex-col">
      <StorefrontSync />
      <Navbar kategori={kategori} mode="store" />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 md:px-6 lg:px-8">
        {children}
      </main>
      <Footer />
    </div>
  );
}
