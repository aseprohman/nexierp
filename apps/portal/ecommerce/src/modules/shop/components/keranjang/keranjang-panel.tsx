"use client";

/**
 * Panel keranjang (orkestrator view keranjang) — daftar item + ringkasan +
 * aksi kosongkan. Data & aksi dari hooks; UI murni menyusun.
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShoppingBag, Trash2 } from "lucide-react";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Kosong, Skeleton } from "@/components/ui/kosong";
import { KeranjangItemRow } from "@/modules/shop/components/keranjang/keranjang-item-row";
import { KeranjangRingkasan } from "@/modules/shop/components/keranjang/keranjang-ringkasan";
import { useKeranjang } from "@/modules/shop/hooks/keranjang-hooks";
import { useKeranjangAksi } from "@/modules/shop/hooks/keranjang-aksi-hooks";

export function KeranjangPanel() {
  const router = useRouter();
  const { item, subtotal, diskonKupon, kuponKode, nilaiBayar, status } = useKeranjang();
  const aksi = useKeranjangAksi();
  // Konfirmasi delete (STD-06) — hapus item & kosongkan keranjang wajib
  // lewat dialog; stepper qty turun ke 0 juga diarahkan ke konfirmasi hapus.
  const [konfirmasi, setKonfirmasi] = useState<
    { jenis: "item"; id: number; judul: string } | { jenis: "kosong" } | null
  >(null);
  const eksekusiKonfirmasi = () => {
    if (!konfirmasi) return;
    if (konfirmasi.jenis === "item") void aksi.hapus(konfirmasi.id);
    else void aksi.kosongkan();
    setKonfirmasi(null);
  };

  if (status !== "siap") {
    return (
      <div className="space-y-3">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (item.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <Kosong
          judul="Keranjang masih kosong"
          pesan="Yuk jelajahi katalog dan temukan produk favoritmu."
        />
        <Button onClick={() => router.push("/produk")}>
          <ShoppingBag className="size-4" aria-hidden /> Mulai belanja
        </Button>
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-sm font-bold text-slate-600">{item.length} jenis produk</p>
          <Button
            varian="ghost"
            ukuran="sm"
            memuat={aksi.slugProses === "kosongkan"}
            onClick={() => setKonfirmasi({ jenis: "kosong" })}
            className="text-slate-500 hover:bg-rose-50 hover:text-rose-600"
          >
            <Trash2 className="size-4" aria-hidden /> Kosongkan
          </Button>
        </div>
        <ul className="space-y-3">
          {item.map((row) => (
            <KeranjangItemRow
              key={row.id}
              item={row}
              sedangProses={aksi.slugProses === `item:${row.id}`}
              onUbahQty={(id, qty) => {
                if (qty <= 0) {
                  const baris = item.find((r) => r.id === id);
                  setKonfirmasi({ jenis: "item", id, judul: baris?.judul ?? "produk" });
                } else void aksi.ubahQty(id, qty);
              }}
              onHapus={(id) => {
                const baris = item.find((r) => r.id === id);
                setKonfirmasi({ jenis: "item", id, judul: baris?.judul ?? "produk" });
              }}
            />
          ))}
        </ul>
      </div>

      <div className="lg:sticky lg:top-36 lg:self-start">
        <KeranjangRingkasan
          subtotal={subtotal}
          diskonKupon={diskonKupon}
          kuponKode={kuponKode}
          nilaiBayar={nilaiBayar}
          kosong={item.length === 0}
          sedangKupon={aksi.slugProses === "kupon"}
          onPasangKupon={(kode) => void aksi.pasangKupon(kode)}
          onLepasKupon={() => void aksi.lepasKupon()}
          lanjutKeCheckout={() => router.push("/checkout")}
        />
        <p className="mt-3 text-center text-[11px] text-slate-400">
          Butuh produk lain?{" "}
          <Link href="/produk" className="font-bold text-brand-700 hover:underline">
            Lanjut belanja
          </Link>
        </p>
      </div>

      <ConfirmDialog
        terbuka={konfirmasi != null}
        tutup={() => setKonfirmasi(null)}
        judul={konfirmasi?.jenis === "kosong" ? "Kosongkan keranjang" : "Hapus item keranjang"}
        pesan={
          konfirmasi?.jenis === "kosong" ? (
            <>Kosongkan seluruh isi keranjang? Semua item akan dihapus dari keranjangmu.</>
        ) : (
            <>
              Hapus <strong>{konfirmasi && konfirmasi.jenis === "item" ? konfirmasi.judul : ""}</strong> dari
              keranjangmu? Tindakan ini tidak bisa dibatalkan.
            </>
          )
        }
        teksYa={konfirmasi?.jenis === "kosong" ? "Ya, kosongkan" : "Ya, hapus"}
        memuat={konfirmasi?.jenis === "kosong" ? aksi.slugProses === "kosongkan" : konfirmasi != null && aksi.slugProses === `item:${konfirmasi.id}`}
        onYa={eksekusiKonfirmasi}
      />
    </div>
  );
}
