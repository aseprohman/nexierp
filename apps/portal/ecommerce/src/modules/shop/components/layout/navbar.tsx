"use client";

/**
 * Navbar portal (pola mockup (shop)/(member)): bar promo, pencarian, keranjang,
 * wishlist, menu akun. Dua mode:
 *  - "store" — halaman toko depan (pencarian + strip kategori).
 *  - "member" — area member & checkout: TANPA pencarian & tanpa chip kategori.
 * Data & aksi via hooks (auth/keranjang/wishlist store) — UI murni tampilan.
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  BadgePercent,
  ChevronDown,
  Heart,
  LayoutDashboard,
  LogOut,
  Search,
  ShoppingCart,
  Store,
  X,
} from "lucide-react";

import { inisialOf } from "@/lib/format";
import { useAuthStore } from "@/stores/auth-store";
import { useKeranjang } from "@/modules/shop/hooks/keranjang-hooks";
import { useWishlistStore } from "@/stores/wishlist-store";
import { useAuthAksi } from "@/modules/shop/hooks/auth-aksi-hooks";
import type { EcomKategoriView } from "@nexierp/schemas";

const RECENT_KEY = "nexierp-portal-recent-search";
const RECENT_MAX = 6;

function loadRecent(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((s) => typeof s === "string").slice(0, RECENT_MAX)
      : [];
  } catch {
    return [];
  }
}

export function Navbar({
  kategori,
  mode = "store",
}: {
  kategori: EcomKategoriView[];
  /** "member" = area member: header sama tanpa pencarian & chip kategori. */
  mode?: "store" | "member";
}) {
  const member = mode === "member";
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [recent, setRecent] = useState<string[]>([]);
  /**
   * Box suggestion eksplisit — TIDAK di-derive dari `recent.length > 0`
   * (refactor: dulu sekali focus → box menempel selamanya, tidak ikut
   * ditutup klik-luar/Escape/submid karena handler luar hanya milik akun).
   */
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [akunOpen, setAkunOpen] = useState(false);
  const akunRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLFormElement>(null);

  const authStatus = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.member);
  const { jumlahItem } = useKeranjang();
  const wishlistCount = useWishlistStore((s) => s.slugs.length);
  const { keluar } = useAuthAksi();

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const target = e.target as Node;
      // Dropdown akun — tutup bila klik di luar (idiom lama).
      if (akunRef.current && !akunRef.current.contains(target)) {
        setAkunOpen(false);
      }
      // Box suggestion search — tutup bila area search tidak diakses lagi.
      if (searchRef.current && !searchRef.current.contains(target)) {
        setSearchOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setAkunOpen(false);
        setSearchOpen(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  const submitSearch = (value: string) => {
    const q = value.trim();
    setSearchOpen(false); // navigasi/submit = area search tidak lagi diakses
    if (!q) return;
    const next = [
      q,
      ...loadRecent().filter((r) => r.toLowerCase() !== q.toLowerCase()),
    ].slice(0, RECENT_MAX);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      // abaikan bila storage penuh
    }
    router.push(`/produk?q=${encodeURIComponent(q)}`);
  };

  const doLogout = async () => {
    setAkunOpen(false);
    setMenuOpen(false);
    await keluar();
  };

  return (
    <>
      {/* Bar promo atas */}
      <div className="bg-brand-950 text-white">
        <div className="mx-auto flex max-w-7xl items-center justify-center gap-2 px-4 py-2 text-center text-[11px] font-medium md:text-xs">
          <BadgePercent className="size-3.5 shrink-0 text-amber-300" aria-hidden />
          <span className="truncate">
            <strong className="font-bold text-amber-300">Big Sale</strong> — diskon
            hingga 70% + voucher{" "}
            <span className="font-mono font-bold">GRATISONGKIR</span> setiap hari
          </span>
        </div>
      </div>

      <header className="sticky top-0 z-50 bg-white shadow-sm">
        <nav className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 md:h-[4.5rem] md:gap-5 md:px-6 lg:px-8">
          {/* Logo */}
          <Link href="/" className="flex shrink-0 items-center gap-2" aria-label="Beranda NexiShop">
            <span className="grid size-10 place-items-center rounded-xl bg-gradient-to-br from-brand-600 to-brand-800 text-lg font-black text-white shadow-md shadow-brand-600/30">
              N
            </span>
            <span className="hidden text-xl font-black tracking-tight text-brand-900 sm:block">
              Nexi<span className="text-amber-500">Shop</span>
            </span>
          </Link>

          {/* Pencarian — disembunyikan di mode member */}
          {member ? (
            <div className="flex-1" />
          ) : (
            <form
              ref={searchRef}
              className="relative flex-1"
              onSubmit={(e) => {
                e.preventDefault();
                submitSearch(query);
              }}
            >
              <div className="flex items-center gap-2 rounded-full bg-slate-100 px-4 py-2.5 ring-1 ring-transparent transition focus-within:bg-white focus-within:ring-2 focus-within:ring-brand-500">
                <Search className="size-4.5 shrink-0 text-slate-400" aria-hidden />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onFocus={() => {
                    setRecent(loadRecent());
                    setSearchOpen(true);
                  }}
                  placeholder="Cari produk di NexiShop…"
                  aria-label="Cari produk"
                  aria-expanded={searchOpen}
                  className="w-full bg-transparent text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />
                {query ? (
                  <button
                    type="button"
                    aria-label="Hapus pencarian"
                    onClick={() => setQuery("")}
                    className="grid size-5 shrink-0 place-items-center rounded-full bg-slate-200 text-slate-500 hover:bg-slate-300"
                  >
                    <X className="size-3" aria-hidden />
                  </button>
                ) : null}
                <button
                  type="submit"
                  className="hidden shrink-0 rounded-full bg-brand-600 px-5 py-1.5 text-xs font-bold text-white transition hover:bg-brand-700 md:block"
                >
                  Cari
                </button>
              </div>

              {searchOpen && recent.length > 0 ? (
                <div className="absolute inset-x-0 top-full z-40 mt-2 rounded-2xl bg-white p-4 shadow-2xl ring-1 ring-slate-100">
                  <p className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                    Pencarian terakhir
                  </p>
                  <ul className="mt-2 space-y-1">
                    {recent.map((r) => (
                      <li key={r}>
                        <button
                          type="button"
                          onClick={() => {
                            setQuery(r);
                            submitSearch(r);
                          }}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-semibold text-slate-700 transition hover:bg-brand-50"
                        >
                          {r}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </form>
          )}

          {/* Aksi kanan */}
          <div className="flex shrink-0 items-center gap-1 md:gap-1.5">
            <Link
              href="/akun/wishlist"
              aria-label="Wishlist"
              className="relative hidden size-10 place-items-center rounded-full text-slate-600 transition hover:bg-brand-50 hover:text-brand-700 sm:grid"
            >
              <Heart className="size-5" aria-hidden />
              {wishlistCount > 0 ? (
                <span className="absolute -top-0.5 -right-0.5 grid size-4.5 place-items-center rounded-full bg-rose-500 text-[9px] font-black text-white ring-2 ring-white">
                  {wishlistCount}
                </span>
              ) : null}
            </Link>

            <Link
              href="/keranjang"
              aria-label={jumlahItem ? `Keranjang, ${jumlahItem} item` : "Keranjang"}
              className="relative grid size-10 place-items-center rounded-full text-slate-600 transition hover:bg-brand-50 hover:text-brand-700"
            >
              <ShoppingCart className="size-5" aria-hidden />
              {jumlahItem > 0 ? (
                <span className="absolute -top-0.5 -right-0.5 grid size-4.5 place-items-center rounded-full bg-amber-500 text-[9px] font-black text-slate-900 ring-2 ring-white">
                  {jumlahItem}
                </span>
              ) : null}
            </Link>

            {/* Akun */}
            <div ref={akunRef} className="relative">
              {authStatus !== "siap" ? (
                <span className="block h-10 w-24 animate-pulse rounded-full bg-slate-200" />
              ) : user ? (
                <>
                  <button
                    type="button"
                    onClick={() => setAkunOpen((v) => !v)}
                    aria-expanded={akunOpen}
                    aria-haspopup="menu"
                    className="flex items-center gap-2 rounded-full py-1.5 pr-2.5 pl-1.5 transition hover:bg-brand-50"
                  >
                    <span className="grid size-8 place-items-center rounded-full bg-gradient-to-br from-brand-600 to-brand-800 text-xs font-black text-white">
                      {inisialOf(user.nama)}
                    </span>
                    <span className="hidden max-w-28 truncate text-sm font-bold text-slate-900 md:block">
                      {user.nama.split(" ")[0]}
                    </span>
                    <ChevronDown
                      className={`hidden size-4 text-slate-400 transition-transform md:block ${akunOpen ? "rotate-180" : ""}`}
                      aria-hidden
                    />
                  </button>

                  {akunOpen ? (
                    // Dropdown akun — CUKUP info member + Keluar (navigasi
                    // lengkap = sidebar member, satu sumber menu).
                    <div
                      role="menu"
                      className="absolute right-0 z-40 mt-2 w-64 overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-100"
                    >
                      <div className="flex items-center gap-3 bg-gradient-to-br from-brand-700 to-brand-900 px-4 py-4 text-white">
                        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white/15 text-sm font-black">
                          {inisialOf(user.nama)}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-extrabold">{user.nama}</p>
                          <p className="truncate text-xs text-white/70">{user.email}</p>
                        </div>
                      </div>
                      <div className="p-2">
                        <Link
                          href="/akun"
                          onClick={() => setAkunOpen(false)}
                          className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-brand-50 hover:text-brand-700"
                        >
                          <LayoutDashboard className="size-4" aria-hidden />
                          Dashboard
                        </Link>
                        <button
                          type="button"
                          onClick={doLogout}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-rose-600 transition hover:bg-rose-50"
                        >
                          <LogOut className="size-4" aria-hidden />
                          Keluar
                        </button>
                      </div>
                    </div>
                  ) : null}
                </>
              ) : (
                <div className="flex items-center gap-1.5">
                  <Link
                    href="/masuk"
                    className="rounded-full px-3 py-2 text-sm font-bold text-brand-700 transition hover:bg-brand-50 md:px-4"
                  >
                    Masuk
                  </Link>
                  <Link
                    href="/daftar"
                    className="rounded-full bg-brand-600 px-3.5 py-2 text-sm font-bold text-white shadow-md shadow-brand-600/25 transition hover:bg-brand-700 md:px-5"
                  >
                    Daftar
                  </Link>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label={menuOpen ? "Tutup menu" : "Buka menu"}
              aria-expanded={menuOpen}
              className="grid size-10 place-items-center rounded-xl bg-brand-50 text-brand-800 transition hover:bg-brand-100 lg:hidden"
            >
              {menuOpen ? <X className="size-5" aria-hidden /> : <Store className="size-5" aria-hidden />}
            </button>
          </div>
        </nav>

        {/* Strip kategori (desktop) — mode member hanya Flash Sale */}
        <div className="hidden border-t border-slate-100 lg:block">
          <div className="mx-auto flex max-w-7xl items-center gap-1 px-4 py-1.5 md:px-6 lg:px-8">
            <Link
              href="/produk?flash=1"
              className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1.5 text-xs font-extrabold text-amber-700 ring-1 ring-amber-200 transition hover:bg-amber-100"
            >
              <BadgePercent className="size-3.5" aria-hidden /> Flash Sale
            </Link>
            {!member
              ? kategori.map((c) => (
                  <Link
                    key={c.slug}
                    href={`/produk?kategori=${encodeURIComponent(c.slug)}`}
                    className="rounded-full px-3 py-1.5 text-xs font-bold text-slate-600 transition hover:bg-brand-50 hover:text-brand-700"
                  >
                    {c.labelPendek ?? c.nama}
                  </Link>
                ))
              : null}
          </div>
        </div>

        {/* Menu mobile */}
        {menuOpen ? (
          <div className="overflow-hidden border-t border-slate-100 bg-white lg:hidden">
            <div className="space-y-1 px-4 py-4">
              {!member ? (
                <>
                  <Link
                    href="/produk"
                    onClick={() => setMenuOpen(false)}
                    className="block rounded-xl px-4 py-3 text-sm font-bold text-slate-900 transition hover:bg-brand-50"
                  >
                    Semua Produk
                  </Link>
                  <Link
                    href="/produk?flash=1"
                    onClick={() => setMenuOpen(false)}
                    className="block rounded-xl px-4 py-3 text-sm font-bold text-amber-700 transition hover:bg-amber-50"
                  >
                    Flash Sale
                  </Link>
                  <div className="flex flex-wrap gap-2 px-2 pt-2">
                    {kategori.map((c) => (
                      <Link
                        key={c.slug}
                        href={`/produk?kategori=${encodeURIComponent(c.slug)}`}
                        onClick={() => setMenuOpen(false)}
                        className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-600 transition hover:bg-brand-100"
                      >
                        {c.labelPendek ?? c.nama}
                      </Link>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <Link
                    href="/akun"
                    onClick={() => setMenuOpen(false)}
                    className="block rounded-xl px-4 py-3 text-sm font-bold text-slate-900 transition hover:bg-brand-50"
                  >
                    Dashboard Akun
                  </Link>
                  <Link
                    href="/akun/pesanan"
                    onClick={() => setMenuOpen(false)}
                    className="block rounded-xl px-4 py-3 text-sm font-bold text-slate-900 transition hover:bg-brand-50"
                  >
                    Pesanan Saya
                  </Link>
                </>
              )}
            </div>
          </div>
        ) : null}
      </header>
    </>
  );
}
