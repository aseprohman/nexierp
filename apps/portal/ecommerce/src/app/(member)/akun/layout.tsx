/**
 * Layout area akun — sidebar member (identitas + poin + menu) + konten.
 */

import { MemberSidebar } from "@/modules/shop/components/member/member-sidebar";

export default function AkunLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
      <MemberSidebar />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
