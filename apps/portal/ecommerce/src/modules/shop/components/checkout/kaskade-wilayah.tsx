"use client";

/**
 * Kaskade wilayah (provinsi → kota → kecamatan → kelurahan) — konsumsi
 * endpoint CORE /system/wilayah via lib/wilayah.ts. Anak baru dimuat setelah
 * induk terpilih; kelurahan menghasilkan idCoreKelurahanKirim + kodePos.
 */

import { useEffect, useMemo, useState } from "react";

import { Select } from "@/components/ui/select";
import { ambilKecamatan, ambilKelurahan, ambilKota, ambilProvinsi } from "@/lib/wilayah";
import type {
  WilayahKecamatanView,
  WilayahKelurahanView,
  WilayahKotaView,
  WilayahProvinsiView,
} from "@nexierp/schemas";

export function KaskadeWilayah({
  idProvinsi,
  idKota,
  idKecamatan,
  idKelurahan,
  onChange,
}: {
  idProvinsi: number | null;
  idKota: number | null;
  idKecamatan: number | null;
  idKelurahan: number | null;
  /** Setiap level berubah — kelurahan non-null menyertakan kodePos. */
  onChange: (pilih: {
    idProvinsi: number | null;
    idKota: number | null;
    idKecamatan: number | null;
    idKelurahan: number | null;
    kodePos: string | null;
    rantai: string | null;
  }) => void;
}) {
  const [provinsi, setProvinsi] = useState<WilayahProvinsiView[]>([]);
  const [kota, setKota] = useState<WilayahKotaView[]>([]);
  const [kecamatan, setKecamatan] = useState<WilayahKecamatanView[]>([]);
  const [kelurahan, setKelurahan] = useState<WilayahKelurahanView[]>([]);

  // Provinsi sekali di mount.
  useEffect(() => {
    let hidup = true;
    ambilProvinsi()
      .then((rows) => {
        if (hidup) setProvinsi(rows);
      })
      .catch(() => undefined);
    return () => {
      hidup = false;
    };
  }, []);

  // Anak dimuat saat induk berubah (enabled-guard manual).
  useEffect(() => {
    if (idProvinsi == null) return;
    let hidup = true;
    ambilKota(idProvinsi)
      .then((rows) => {
        if (hidup) setKota(rows);
      })
      .catch(() => undefined);
    return () => {
      hidup = false;
    };
  }, [idProvinsi]);

  useEffect(() => {
    if (idKota == null) return;
    let hidup = true;
    ambilKecamatan(idKota)
      .then((rows) => {
        if (hidup) setKecamatan(rows);
      })
      .catch(() => undefined);
    return () => {
      hidup = false;
    };
  }, [idKota]);

  useEffect(() => {
    if (idKecamatan == null) return;
    let hidup = true;
    ambilKelurahan(idKecamatan)
      .then((rows) => {
        if (hidup) setKelurahan(rows);
      })
      .catch(() => undefined);
    return () => {
      hidup = false;
    };
  }, [idKecamatan]);

  const namaTerpilih = useMemo(() => {
    const p = provinsi.find((x) => x.id === idProvinsi)?.nama;
    const k = kota.find((x) => x.id === idKota)?.nama;
    const c = kecamatan.find((x) => x.id === idKecamatan)?.nama;
    const l = kelurahan.find((x) => x.id === idKelurahan)?.nama;
    return [l, c, k, p].filter(Boolean).join(", ") || null;
  }, [provinsi, kota, kecamatan, kelurahan, idProvinsi, idKota, idKecamatan, idKelurahan]);

  const pilih = (
    level: "provinsi" | "kota" | "kecamatan" | "kelurahan",
    nilai: number | null,
    kodePos?: string | null,
  ) => {
    const next = {
      idProvinsi,
      idKota,
      idKecamatan,
      idKelurahan,
      kodePos: null,
      rantai: null,
    };
    if (level === "provinsi") {
      onChange({ ...next, idProvinsi: nilai, idKota: null, idKecamatan: null, idKelurahan: null });
    } else if (level === "kota") {
      onChange({ ...next, idKota: nilai, idKecamatan: null, idKelurahan: null });
    } else if (level === "kecamatan") {
      onChange({ ...next, idKecamatan: nilai, idKelurahan: null });
    } else {
      const kel = kelurahan.find((x) => x.id === nilai);
      const rantai = [
        kel?.nama,
        kecamatan.find((x) => x.id === idKecamatan)?.nama,
        kota.find((x) => x.id === idKota)?.nama,
        provinsi.find((x) => x.id === idProvinsi)?.nama,
      ]
        .filter(Boolean)
        .join(", ");
      onChange({
        ...next,
        idKelurahan: nilai,
        kodePos: kel?.kodePos ?? kodePos ?? null,
        rantai: rantai || null,
      });
    }
  };

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Select
        aria-label="Provinsi"
        value={idProvinsi ?? ""}
        onChange={(e) => pilih("provinsi", e.target.value ? Number(e.target.value) : null)}
      >
        <option value="">Pilih provinsi…</option>
        {provinsi.map((p) => (
          <option key={p.id} value={p.id}>
            {p.nama}
          </option>
        ))}
      </Select>

      <Select
        aria-label="Kota / Kabupaten"
        value={idKota ?? ""}
        onChange={(e) => pilih("kota", e.target.value ? Number(e.target.value) : null)}
        disabled={idProvinsi == null}
      >
        <option value="">{idProvinsi == null ? "Pilih provinsi dulu" : "Pilih kota/kabupaten…"}</option>
        {kota.map((k) => (
          <option key={k.id} value={k.id}>
            {k.nama}
          </option>
        ))}
      </Select>

      <Select
        aria-label="Kecamatan"
        value={idKecamatan ?? ""}
        onChange={(e) => pilih("kecamatan", e.target.value ? Number(e.target.value) : null)}
        disabled={idKota == null}
      >
        <option value="">{idKota == null ? "Pilih kota dulu" : "Pilih kecamatan…"}</option>
        {kecamatan.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nama}
          </option>
        ))}
      </Select>

      <Select
        aria-label="Kelurahan / Desa"
        value={idKelurahan ?? ""}
        onChange={(e) => pilih("kelurahan", e.target.value ? Number(e.target.value) : null)}
        disabled={idKecamatan == null}
      >
        <option value="">{idKecamatan == null ? "Pilih kecamatan dulu" : "Pilih kelurahan/desa…"}</option>
        {kelurahan.map((l) => (
          <option key={l.id} value={l.id}>
            {l.nama}
            {l.kodePos ? ` (${l.kodePos})` : ""}
          </option>
        ))}
      </Select>

      {namaTerpilih && idKelurahan != null ? (
        <p className="text-[11px] font-semibold text-slate-500 sm:col-span-2">
          {namaTerpilih}
        </p>
      ) : null}
    </div>
  );
}
