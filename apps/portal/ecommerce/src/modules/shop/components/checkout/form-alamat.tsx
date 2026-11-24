"use client";

/**
 * Form alamat (dialog) — tambah/ubah alamat tersimpan member. Kaskade
 * wilayah + field teks. Validasi schema satu sumber di hook aksi. Isian form
 * di-init dari `alamat` lewat KEY remount (tanpa setState di effect).
 */

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { KaskadeWilayah } from "@/modules/shop/components/checkout/kaskade-wilayah";
import { useAlamatAksi } from "@/modules/shop/hooks/member-aksi-hooks";
import type { EcomAlamatView } from "@nexierp/schemas";

export function FormAlamat({
  terbuka,
  tutup,
  alamat,
  onSelesai,
}: {
  terbuka: boolean;
  tutup: () => void;
  /** Null = tambah baru; terisi = ubah. */
  alamat?: EcomAlamatView | null;
  /** Dipanggil bila tersimpan (refetch daftar). */
  onSelesai: () => void;
}) {
  return (
    <Dialog terbuka={terbuka} tutup={tutup} judul={alamat ? "Ubah Alamat" : "Tambah Alamat"} className="max-w-2xl">
      {terbuka ? (
        <FormAlamatIsi
          key={alamat?.id ?? "baru"}
          alamat={alamat ?? null}
          tutup={tutup}
          onSelesai={onSelesai}
        />
      ) : null}
    </Dialog>
  );
}

/** Isi form — di-mount hanya saat dialog terbuka (init state dari props). */
function FormAlamatIsi({
  alamat,
  tutup,
  onSelesai,
}: {
  alamat: EcomAlamatView | null;
  tutup: () => void;
  onSelesai: () => void;
}) {
  const { buat, ubah, sedangSimpan } = useAlamatAksi();
  const [f, setF] = useState(() => ({
    penerima: alamat?.penerima ?? "",
    telepon: alamat?.telepon ?? "",
    label: alamat?.label ?? "",
    alamatLengkap: alamat?.alamatLengkap ?? "",
    kodePos: alamat?.kodePos ?? "",
    tandaUtama: alamat?.tandaUtama ?? false,
    idCoreProvinsi: alamat?.idCoreProvinsi ?? null,
    idCoreKota: alamat?.idCoreKota ?? null,
    idCoreKecamatan: alamat?.idCoreKecamatan ?? null,
    idCoreKelurahan: alamat?.idCoreKelurahan ?? null,
  }));

  const simpan = async () => {
    if (alamat == null) {
      const ok = await buat({
        penerima: f.penerima.trim(),
        telepon: f.telepon.trim(),
        label: f.label.trim() || null,
        idCoreProvinsi: f.idCoreProvinsi ?? 0,
        idCoreKota: f.idCoreKota ?? 0,
        idCoreKecamatan: f.idCoreKecamatan ?? 0,
        idCoreKelurahan: f.idCoreKelurahan ?? 0,
        kodePos: f.kodePos.trim() || null,
        alamatLengkap: f.alamatLengkap.trim(),
        tandaUtama: f.tandaUtama,
      });
      if (ok) {
        tutup();
        onSelesai();
      }
    } else {
      const ok = await ubah(alamat.id, {
        version: alamat.version,
        ...(f.penerima.trim() ? { penerima: f.penerima.trim() } : {}),
        ...(f.telepon.trim() ? { telepon: f.telepon.trim() } : {}),
        ...(f.label.trim() ? { label: f.label.trim() } : {}),
        ...(f.idCoreProvinsi ? { idCoreProvinsi: f.idCoreProvinsi } : {}),
        ...(f.idCoreKota ? { idCoreKota: f.idCoreKota } : {}),
        ...(f.idCoreKecamatan ? { idCoreKecamatan: f.idCoreKecamatan } : {}),
        ...(f.idCoreKelurahan ? { idCoreKelurahan: f.idCoreKelurahan } : {}),
        ...(f.kodePos.trim() ? { kodePos: f.kodePos.trim() } : {}),
        ...(f.alamatLengkap.trim() ? { alamatLengkap: f.alamatLengkap.trim() } : {}),
        tandaUtama: f.tandaUtama,
      });
      if (ok) {
        tutup();
        onSelesai();
      }
    }
  };

  const wajibLengkap =
    f.penerima.trim() &&
    f.telepon.trim() &&
    f.alamatLengkap.trim() &&
    f.idCoreKelurahan != null;

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void simpan();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="al-penerima" className="mb-1.5 block text-xs font-extrabold tracking-wider text-slate-500 uppercase">
            Nama Penerima
          </label>
          <Input
            id="al-penerima"
            value={f.penerima}
            onChange={(e) => setF({ ...f, penerima: e.target.value })}
            required
          />
        </div>
        <div>
          <label htmlFor="al-telepon" className="mb-1.5 block text-xs font-extrabold tracking-wider text-slate-500 uppercase">
            Telepon
          </label>
          <Input
            id="al-telepon"
            value={f.telepon}
            onChange={(e) => setF({ ...f, telepon: e.target.value })}
            inputMode="tel"
            required
          />
        </div>
      </div>

      <div>
        <label htmlFor="al-label" className="mb-1.5 block text-xs font-extrabold tracking-wider text-slate-500 uppercase">
          Label (opsional)
        </label>
        <Input
          id="al-label"
          value={f.label}
          onChange={(e) => setF({ ...f, label: e.target.value })}
          placeholder="mis. Rumah, Kantor"
        />
      </div>

      <div>
        <span className="mb-1.5 block text-xs font-extrabold tracking-wider text-slate-500 uppercase">
          Wilayah
        </span>
        <KaskadeWilayah
          idProvinsi={f.idCoreProvinsi}
          idKota={f.idCoreKota}
          idKecamatan={f.idCoreKecamatan}
          idKelurahan={f.idCoreKelurahan}
          onChange={(pilih) =>
            setF({
              ...f,
              idCoreProvinsi: pilih.idProvinsi,
              idCoreKota: pilih.idKota,
              idCoreKecamatan: pilih.idKecamatan,
              idCoreKelurahan: pilih.idKelurahan,
              kodePos: pilih.kodePos ?? f.kodePos,
            })
          }
        />
      </div>

      <div>
        <label htmlFor="al-lengkap" className="mb-1.5 block text-xs font-extrabold tracking-wider text-slate-500 uppercase">
          Alamat Lengkap
        </label>
        <Input
          id="al-lengkap"
          value={f.alamatLengkap}
          onChange={(e) => setF({ ...f, alamatLengkap: e.target.value })}
          placeholder="Jalan, nomor, RT/RW"
          required
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="al-kodepos" className="mb-1.5 block text-xs font-extrabold tracking-wider text-slate-500 uppercase">
            Kode Pos
          </label>
          <Input
            id="al-kodepos"
            value={f.kodePos}
            onChange={(e) => setF({ ...f, kodePos: e.target.value })}
            inputMode="numeric"
          />
        </div>
        <label className="flex items-center gap-2 self-end pb-2 text-sm font-bold text-slate-600">
          <input
            type="checkbox"
            checked={f.tandaUtama}
            onChange={(e) => setF({ ...f, tandaUtama: e.target.checked })}
            className="size-4 rounded accent-brand-600"
          />
          Jadikan alamat utama
        </label>
      </div>

      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" varian="outline" onClick={tutup}>
          Batal
        </Button>
        <Button type="submit" memuat={sedangSimpan} disabled={!wajibLengkap}>
          Simpan Alamat
        </Button>
      </div>
    </form>
  );
}
