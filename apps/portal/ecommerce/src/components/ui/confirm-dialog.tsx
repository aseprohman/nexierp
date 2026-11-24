"use client";

/**
 * ConfirmDialog — konfirmasi eksplisit untuk SEMUA aksi delete/hapus di
 * portal (STD-06 — aksi merusak wajib konfirmasi): hapus item & kosongkan
 * keranjang, hapus alamat, dst. Komponen L1 satu sumber — dipakai via props,
 * tanpa wiring bisnis (hasil aksi diputuskan pemanggil).
 */

import { AlertTriangle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

export function ConfirmDialog({
  terbuka,
  tutup,
  judul,
  pesan,
  teksYa = "Hapus",
  memuat = false,
  onYa,
}: {
  terbuka: boolean;
  tutup: () => void;
  judul: string;
  /** Isi konfirmasi — boleh ReactNode (mis. nama item ditebalkan). */
  pesan: React.ReactNode;
  teksYa?: string;
  memuat?: boolean;
  onYa: () => void;
}) {
  return (
    <Dialog terbuka={terbuka} tutup={tutup} judul={judul}>
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-rose-100 text-rose-600">
            <AlertTriangle className="size-5" aria-hidden />
          </span>
          <p className="text-sm leading-relaxed text-slate-600">{pesan}</p>
        </div>
        <div className="flex justify-end gap-2">
          <Button varian="outline" onClick={tutup} disabled={memuat}>
            Batal
          </Button>
          <Button
            varian="danger"
            onClick={() => onYa()}
            memuat={memuat}
          >
            {teksYa}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
