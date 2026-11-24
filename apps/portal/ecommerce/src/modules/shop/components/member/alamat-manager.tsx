"use client";

/**
 * Manager alamat member — daftar kartu alamat (utama ditandai), tambah/ubah
 * via dialog FormAlamat, hapus dengan konfirmasi. Data via hook useAlamat,
 * aksi via useAlamatAksi.
 */

import { useState } from "react";
import { MapPin, Pencil, Plus, Star, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Kosong, Skeleton } from "@/components/ui/kosong";
import { FormAlamat } from "@/modules/shop/components/checkout/form-alamat";
import { useAlamat } from "@/modules/shop/hooks/member-hooks";
import { useAlamatAksi } from "@/modules/shop/hooks/member-aksi-hooks";
import type { EcomAlamatView } from "@nexierp/schemas";

export function AlamatManager() {
  const { alamat, status, muat } = useAlamat();
  const aksi = useAlamatAksi();
  const [dialogTerbuka, setDialogTerbuka] = useState(false);
  const [dialogAlamat, setDialogAlamat] = useState<EcomAlamatView | null>(null);
  const [hapusTarget, setHapusTarget] = useState<EcomAlamatView | null>(null);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm font-bold text-slate-600">
          {status === "siap" ? `${alamat.length} alamat tersimpan` : "Memuat…"}
        </p>
        <Button
          ukuran="sm"
          onClick={() => {
            setDialogAlamat(null);
            setDialogTerbuka(true);
          }}
        >
          <Plus className="size-3.5" aria-hidden /> Tambah alamat
        </Button>
      </div>

      {status !== "siap" ? (
        <Skeleton className="h-40 w-full" />
      ) : alamat.length === 0 ? (
        <Kosong
          judul="Belum ada alamat"
          pesan="Simpan alamat agar checkout lebih cepat di kemudian hari."
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {alamat.map((a) => (
            <li
              key={a.id}
              className="relative rounded-2xl bg-white p-4 ring-1 ring-slate-200"
            >
              <p className="flex flex-wrap items-center gap-2 text-sm font-extrabold text-slate-900">
                {a.penerima}
                {a.tandaUtama ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-700">
                    <Star className="size-3 fill-amber-500 text-amber-500" aria-hidden /> Utama
                  </span>
                ) : null}
                {a.label ? (
                  <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-black text-brand-700">
                    {a.label}
                  </span>
                ) : null}
              </p>
              <p className="mt-1 text-xs text-slate-500">{a.telepon}</p>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                {a.alamatLengkap} —{" "}
                {[a.kelurahanNama, a.kecamatanNama, a.kotaNama, a.provinsiNama]
                  .filter(Boolean)
                  .join(", ")}
                {a.kodePos ? ` (${a.kodePos})` : ""}
              </p>
              <div className="mt-3 flex gap-1.5">
                <Button
                  varian="sekunder"
                  ukuran="sm"
                  onClick={() => {
                    setDialogAlamat(a);
                    setDialogTerbuka(true);
                  }}
                >
                  <Pencil className="size-3.5" aria-hidden /> Ubah
                </Button>
                <Button
                  varian="ghost"
                  ukuran="sm"
                  onClick={() => setHapusTarget(a)}
                  className="text-rose-600 hover:bg-rose-50"
                >
                  <Trash2 className="size-3.5" aria-hidden /> Hapus
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <FormAlamat
        terbuka={dialogTerbuka}
        tutup={() => setDialogTerbuka(false)}
        alamat={dialogAlamat}
        onSelesai={muat}
      />

      <Dialog
        terbuka={hapusTarget != null}
        tutup={() => setHapusTarget(null)}
        judul="Hapus alamat"
      >
        <div className="space-y-3">
          <p className="flex items-start gap-2 text-sm text-slate-600">
            <MapPin className="mt-0.5 size-4 shrink-0 text-rose-500" aria-hidden />
            Hapus alamat <strong>{hapusTarget?.penerima}</strong>? Tindakan ini
            tidak bisa dibatalkan.
          </p>
          <div className="flex justify-end gap-2">
            <Button varian="outline" onClick={() => setHapusTarget(null)}>
              Batal
            </Button>
            <Button
              varian="danger"
              memuat={aksi.sedangSimpan}
              onClick={() =>
                void aksi.hapus(hapusTarget!.id).then((ok) => {
                  if (ok) {
                    setHapusTarget(null);
                    muat();
                  }
                })
              }
            >
              Hapus
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
