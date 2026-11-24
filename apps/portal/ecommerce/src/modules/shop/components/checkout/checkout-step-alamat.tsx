"use client";

/**
 * Langkah 1 checkout — ALAMAT: pilih alamat tersimpan (atau ubah) atau isi
 * manual (kaskade wilayah). State hidup di orkestrator (checkout-view) —
 * bolak-balik langkah tidak menghilangkan isian.
 */

import { useState } from "react";
import { Pencil, Plus, UserRound } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormAlamat } from "@/modules/shop/components/checkout/form-alamat";
import { KaskadeWilayah } from "@/modules/shop/components/checkout/kaskade-wilayah";
import { alamatKeState, type AlamatKirimState } from "@/modules/shop/types/checkout-types";
import type { EcomAlamatView } from "@nexierp/schemas";

export function CheckoutStepAlamat({
  state,
  onChange,
  alamatTersimpan,
  onMuatAlamat,
  onLanjut,
}: {
  state: AlamatKirimState;
  /** Teruskan perubahan field ke orkestrator. */
  onChange: (state: AlamatKirimState) => void;
  alamatTersimpan: EcomAlamatView[];
  /** Refetch daftar alamat setelah tambah/ubah via dialog. */
  onMuatAlamat: () => void;
  onLanjut: () => void;
}) {
  const [dialogTerbuka, setDialogTerbuka] = useState(false);
  const [dialogAlamat, setDialogAlamat] = useState<EcomAlamatView | null>(null);

  const lengkap =
    state.penerima.trim() &&
    state.telepon.trim() &&
    state.alamatKirim.trim() &&
    state.idCoreKelurahanKirim != null;

  return (
    <div className="space-y-5">
      {/* Alamat tersimpan */}
      <section aria-label="Alamat tersimpan">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-extrabold text-slate-900">Alamat tersimpan</h2>
          <Button
            varian="sekunder"
            ukuran="sm"
            onClick={() => {
              setDialogAlamat(null);
              setDialogTerbuka(true);
            }}
          >
            <Plus className="size-3.5" aria-hidden /> Alamat baru
          </Button>
        </div>

        {alamatTersimpan.length === 0 ? (
          <p className="rounded-xl bg-slate-50 p-3 text-xs font-semibold text-slate-500 ring-1 ring-slate-100">
            Belum ada alamat tersimpan — isi form di bawah. Alamat bisa disimpan
            lewat Akun → Alamat Pengiriman.
          </p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {alamatTersimpan.map((a) => {
              const aktif = state.idCoreKelurahanKirim === a.idCoreKelurahan;
              return (
                <li key={a.id} className={`relative rounded-2xl p-3 ring-1 transition ${aktif ? "bg-brand-50 ring-2 ring-brand-500" : "bg-white ring-slate-200 hover:ring-brand-300"}`}>
                  <button
                    type="button"
                    onClick={() => onChange(alamatKeState(a))}
                    className="w-full text-left"
                  >
                    <p className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
                      <UserRound className="size-4 text-brand-600" aria-hidden />
                      {a.penerima}
                      {a.tandaUtama ? (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-700">
                          Utama
                        </span>
                      ) : null}
                    </p>
                    <p className="mt-1 line-clamp-2 pr-6 text-xs text-slate-500">
                      {a.alamatLengkap} —{" "}
                      {[a.kelurahanNama, a.kecamatanNama, a.kotaNama].filter(Boolean).join(", ")}
                    </p>
                  </button>
                  <button
                    type="button"
                    aria-label={`Ubah alamat ${a.penerima}`}
                    onClick={() => {
                      setDialogAlamat(a);
                      setDialogTerbuka(true);
                    }}
                    className="absolute top-3 right-3 grid size-7 place-items-center rounded-full text-slate-400 transition hover:bg-brand-100 hover:text-brand-700"
                  >
                    <Pencil className="size-3.5" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Form manual */}
      <section
        aria-label="Detail alamat pengiriman"
        className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-slate-200"
      >
        <h2 className="text-sm font-extrabold text-slate-900">Detail penerima</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="ck-penerima" className="mb-1.5 block text-xs font-extrabold tracking-wider text-slate-500 uppercase">
              Nama penerima
            </label>
            <Input
              id="ck-penerima"
              value={state.penerima}
              onChange={(e) => onChange({ ...state, penerima: e.target.value })}
              placeholder="Budi Santoso"
            />
          </div>
          <div>
            <label htmlFor="ck-telepon" className="mb-1.5 block text-xs font-extrabold tracking-wider text-slate-500 uppercase">
              Telepon
            </label>
            <Input
              id="ck-telepon"
              value={state.telepon}
              onChange={(e) => onChange({ ...state, telepon: e.target.value })}
              inputMode="tel"
              placeholder="08xxxxxxxxxx"
            />
          </div>
        </div>

        <div>
          <span className="mb-1.5 block text-xs font-extrabold tracking-wider text-slate-500 uppercase">
            Wilayah (provinsi → kelurahan)
          </span>
          <KaskadeWilayah
            idProvinsi={state.idCoreProvinsi}
            idKota={state.idCoreKota}
            idKecamatan={state.idCoreKecamatan}
            idKelurahan={state.idCoreKelurahanKirim}
            onChange={(pilih) =>
              onChange({
                ...state,
                idCoreProvinsi: pilih.idProvinsi,
                idCoreKota: pilih.idKota,
                idCoreKecamatan: pilih.idKecamatan,
                idCoreKelurahanKirim: pilih.idKelurahan,
                kodePosKirim: pilih.kodePos ?? state.kodePosKirim,
                rantaiWilayah: pilih.rantai ?? state.rantaiWilayah,
              })
            }
          />
        </div>

        <div>
          <label htmlFor="ck-alamat" className="mb-1.5 block text-xs font-extrabold tracking-wider text-slate-500 uppercase">
            Alamat lengkap
          </label>
          <Input
            id="ck-alamat"
            value={state.alamatKirim}
            onChange={(e) => onChange({ ...state, alamatKirim: e.target.value })}
            placeholder="Jalan, nomor, RT/RW"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="ck-kodepos" className="mb-1.5 block text-xs font-extrabold tracking-wider text-slate-500 uppercase">
              Kode pos (opsional)
            </label>
            <Input
              id="ck-kodepos"
              value={state.kodePosKirim ?? ""}
              onChange={(e) => onChange({ ...state, kodePosKirim: e.target.value || null })}
              inputMode="numeric"
            />
          </div>
          {state.rantaiWilayah ? (
            <p className="self-end pb-2 text-[11px] font-semibold text-slate-500">
              {state.rantaiWilayah}
            </p>
          ) : null}
        </div>
      </section>

      <div className="flex justify-end">
        <Button ukuran="lg" onClick={onLanjut} disabled={!lengkap}>
          Lanjut ke pengiriman →
        </Button>
      </div>

      <FormAlamat
        terbuka={dialogTerbuka}
        tutup={() => setDialogTerbuka(false)}
        alamat={dialogAlamat}
        onSelesai={onMuatAlamat}
      />
    </div>
  );
}
