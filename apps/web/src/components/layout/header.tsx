"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { LogOut, Menu } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuthStore } from "@/stores/auth-store";
import { useHydrated } from "@/hooks/use-hydrated";

export function Header({ onOpenMobileNav }: { onOpenMobileNav: () => void }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);

  const handleLogout = () => {
    logout();
    toast.success("Anda telah keluar dari sistem.");
    router.replace("/login");
  };

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b bg-background/80 px-4 backdrop-blur-md lg:px-6 print:hidden">
      <Button
        variant="ghost"
        size="icon"
        className="lg:hidden"
        onClick={onOpenMobileNav}
        aria-label="Buka menu navigasi"
      >
        <Menu className="size-5" />
      </Button>

      <div className="min-w-0">
        <p className="truncate text-sm font-semibold tracking-wide">
          NEXI ERP
        </p>
        <p className="hidden truncate text-xs text-muted-foreground sm:block">
          Integrated Business Suite
        </p>
      </div>

      <div className="ml-auto flex items-center gap-1.5">
        <Separator orientation="vertical" className="mx-1 h-7" />

        {/* Menu pengguna */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="h-9 gap-2 px-2">
              {hydrated && user ? (
                <>
                  <span className="flex size-7 items-center justify-center rounded-full bg-primary/10 text-[10px] font-bold text-primary">
                    {user.name
                      .split(" ")
                      .map((w) => w[0])
                      .slice(0, 2)
                      .join("")}
                  </span>
                  <span className="hidden flex-col items-start leading-tight sm:flex">
                    <span className="text-xs font-semibold">{user.name}</span>
                    <span className="text-[10px] text-muted-foreground">
                      {user.roleLabel}
                    </span>
                  </span>
                </>
              ) : (
                <Skeleton className="h-7 w-24 rounded-full" />
              )}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel>
              <p className="text-sm font-semibold">
                {hydrated ? user?.name : "…"}
              </p>
              <p className="text-xs font-normal text-muted-foreground">
                {hydrated ? user?.email : "…"}
              </p>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
              Role:
              <span className="mt-1 flex flex-wrap gap-1">
                {/* SEMUA role user aktif (primary duluan — urutan backend) —
                    fallback roleLabel bila daftar kosong. */}
                {hydrated && user && user.roles.length > 0 ? (
                  user.roles.map((r) => (
                    <Badge key={r.code} variant="secondary">
                      {r.label}
                    </Badge>
                  ))
                ) : (
                  <Badge variant="secondary">
                    {hydrated ? (user?.roleLabel ?? "—") : "…"}
                  </Badge>
                )}
              </span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onClick={handleLogout}
              className="cursor-pointer"
            >
              <LogOut className="mr-2 size-4" /> Keluar
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
