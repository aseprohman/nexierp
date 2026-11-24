"use client";

/**
 * Sidebar area member (pola mockup akun): kartu identitas + poin, menu
 * navigasi akun. Data via hook member (useMember).
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Heart,
  LayoutDashboard,
  MapPin,
  Package,
  User,
  Wallet,
} from "lucide-react";

import { inisialOf } from "@/lib/format";
import { useMember } from "@/modules/shop/hooks/member-hooks";

const MENU = [
  { href: "/akun", icon: LayoutDashboard, label: "Dashboard" },
  { href: "/akun/pesanan", icon: Package, label: "Pesanan Saya" },
  { href: "/akun/alamat", icon: MapPin, label: "Alamat Pengiriman" },
  { href: "/akun/wishlist", icon: Heart, label: "Wishlist" },
  { href: "/akun/poin", icon: Wallet, label: "Poin Loyalitas" },
  { href: "/akun/profil", icon: User, label: "Profil Saya" },
];

export function MemberSidebar() {
  const pathname = usePathname();
  const { member } = useMember();

  return (
    <aside className="space-y-4 lg:sticky lg:top-36 lg:self-start">
      <section className="overflow-hidden rounded-2xl bg-gradient-to-br from-brand-700 to-brand-900 p-5 text-white">
        <div className="flex items-center gap-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-full bg-white/15 text-base font-black">
            {inisialOf(member?.nama)}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold">{member?.nama ?? "Member"}</p>
            <p className="truncate text-xs text-white/70">{member?.email ?? ""}</p>
          </div>
        </div>
        <div className="mt-4 flex items-center justify-between rounded-xl bg-white/10 px-3 py-2.5">
          <span className="text-xs font-bold text-white/80">Saldo poin</span>
          <span className="font-mono text-base font-black text-amber-300">
            {member?.saldoPoin ?? 0}
          </span>
        </div>
      </section>

      <nav aria-label="Menu akun" className="rounded-2xl bg-white p-2 ring-1 ring-slate-200">
        <ul>
          {MENU.map((m) => {
            const aktif = pathname === m.href;
            return (
              <li key={m.href}>
                <Link
                  href={m.href}
                  className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-bold transition ${
                    aktif
                      ? "bg-brand-50 text-brand-700"
                      : "text-slate-600 hover:bg-slate-50 hover:text-brand-700"
                  }`}
                >
                  <m.icon className="size-4" aria-hidden /> {m.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </aside>
  );
}
