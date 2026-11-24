/**
 * Layout (member) — chrome sama dengan (shop) tapi navbar MODE MEMBER
 * (tanpa pencarian & chip kategori) + guard client redirect /masuk.
 */

import { Footer } from "@/modules/shop/components/layout/footer";
import { MemberGuard } from "@/modules/shop/components/layout/member-guard";
import { Navbar } from "@/modules/shop/components/layout/navbar";
import { StorefrontSync } from "@/modules/shop/components/layout/storefront-sync";
import { ambilKategori } from "@/lib/storefront";

export default async function MemberLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const kategori = await ambilKategori();

  return (
    <div className="flex min-h-screen flex-col">
      <StorefrontSync />
      <MemberGuard />
      <Navbar kategori={kategori} mode="member" />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 md:px-6 lg:px-8">
        {children}
      </main>
      <Footer />
    </div>
  );
}
