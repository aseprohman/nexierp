"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ShieldBan } from "@/components/icons";
import { BrandMark } from "@/components/brand-logo";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Sidebar, SidebarInnerExport } from "@/components/layout/sidebar";
import { Header } from "@/components/layout/header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useHydrated } from "@/hooks/use-hydrated";
import { isModuleEnabled, useModuleRegistry } from "@/hooks/use-modules";
import { useAuthStore } from "@/stores/auth-store";
import { resolveModuleByPath } from "@/config/modules";
import { usePathname } from "next/navigation";
import { connectRealtime, disconnectRealtime } from "@/lib/realtime";

export function AppShell({ children }: { children: React.ReactNode }) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const hydrated = useHydrated();
  const user = useAuthStore((s) => s.user);
  const ready = useAuthStore((s) => s.ready);
  const restore = useAuthStore((s) => s.restore);
  const router = useRouter();
  const pathname = usePathname();
  // Gate overview modul: tampil tanpa sidebar (lebar penuh)
  const isGate = pathname === "/";

  // Sesi dipulihkan dari cookie httpOnly via /auth/me, bukan localStorage.
  useEffect(() => {
    if (hydrated) void restore();
  }, [hydrated, restore]);

  // Realtime: terhubung selama sesi aktif (menerima `rbac.changed` →
  // refreshPermissions otomatis); putus saat logout/sesi berakhir.
  const userId = user?.id;
  useEffect(() => {
    if (userId == null) return;
    connectRealtime();
    return () => disconnectRealtime();
  }, [userId]);

  useEffect(() => {
    if (ready && !user) {
      router.replace("/login");
    }
  }, [ready, user, router]);

  const registry = useModuleRegistry().data;
  // Modul nonaktif → blokir rutenya (nav disembunyikan, akses langsung ditolak).
  const activeModule = resolveModuleByPath(pathname);
  const moduleBlocked =
    !!activeModule && !isModuleEnabled(registry, activeModule.key);

  if (!hydrated || !ready || !user) {
    return (
      <div className="flex min-h-svh flex-col items-center justify-center gap-4 bg-background">
        <BrandMark className="size-12 animate-pulse" />
        <div className="w-56 space-y-2">
          <Skeleton className="mx-auto h-3 w-40" />
          <Skeleton className="mx-auto h-3 w-28" />
        </div>
      </div>
    );
  }

  if (moduleBlocked) {
    return (
      <div className="flex min-h-svh flex-col items-center justify-center gap-4 bg-background px-6 text-center">
        <div className="flex size-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
          <ShieldBan className="size-7" />
        </div>
        <div>
          <h1 className="text-lg font-semibold">Modul dinonaktifkan</h1>
          <p className="mt-1 max-w-md text-sm text-muted-foreground">
            Modul{" "}
            <span className="font-medium text-foreground">
              {activeModule?.name}
            </span>{" "}
            sedang nonaktif. Hubungi administrator melalui menu System →
            Manajemen Modul untuk mengaktifkannya kembali.
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href="/">Kembali ke Overview</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="min-h-svh bg-background">
      {!isGate && <Sidebar />}
      <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
        <SheetContent side="left" className="w-72 gap-0 p-0">
          <SheetTitle className="sr-only">Menu navigasi</SheetTitle>
          <SidebarInnerExport onNavigate={() => setMobileNavOpen(false)} />
        </SheetContent>
      </Sheet>

      <div
        className={
          isGate
            ? "flex min-h-svh flex-col"
            : "flex min-h-svh flex-col lg:pl-64"
        }
      >
        <Header onOpenMobileNav={() => setMobileNavOpen(true)} />
        <main
          className={
            isGate
              ? "mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 lg:px-8 print:max-w-none print:p-0"
              : "mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 lg:px-8 print:max-w-none print:p-0"
          }
        >
          {children}
        </main>
      </div>
    </div>
  );
}
