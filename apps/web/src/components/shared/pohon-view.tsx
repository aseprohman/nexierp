"use client";

/**
 * Pohon tampilan master ber-parent (kategori produk, lokasi stok) — logika
 * turunan & sel nama tree yang dipakai bersama halaman-halaman master.
 * Murni lapisan tampilan: memakai field idInduk yang sudah ada pada row
 * view; komposisi di atas `flattenTreeOptions` (shared/tree-select) —
 * bukan primitif baru.
 */
import type { ReactNode } from "react";
import { ChevronDown, ChevronRight } from "@/components/icons";
import { flattenTreeOptions } from "@/components/shared/tree-select";

/** Lebar indentasi per level kedalaman pohon (px) — pola HierarchicalSelect. */
export const INDENT_PX = 18;

/** Node pohon: row view asli + kedalaman + jumlah anak langsung. */
export interface PohonNode<T> {
  row: T;
  depth: number;
  jumlahAnak: number;
}

/** Ekstraktor identitas row untuk pohon generik. */
export interface PohonAkses<T> {
  id: (row: T) => number;
  idInduk: (row: T) => number | null;
  /** Label penyortir saudara (mis. kode atau nama). */
  label: (row: T) => string;
}

/**
 * Ratakan rows jadi barisan pohon (induk→anak, saudara urut label).
 * Reuse `flattenTreeOptions` (anti-siklus; node yatim diletakkan depth 0
 * paling bawah agar tidak lenyap).
 */
export function bangunPohon<T>(
  rows: readonly T[],
  akses: PohonAkses<T>,
): PohonNode<T>[] {
  const flat = flattenTreeOptions(
    rows.map((r) => ({
      id: String(akses.id(r)),
      label: akses.label(r),
      parentId: akses.idInduk(r) != null ? String(akses.idInduk(r)) : null,
    })),
  );
  const byId = new Map(rows.map((r) => [String(akses.id(r)), r] as const));
  const jumlahAnak = new Map<string, number>();
  for (const r of rows) {
    const p = akses.idInduk(r);
    if (p != null) jumlahAnak.set(String(p), (jumlahAnak.get(String(p)) ?? 0) + 1);
  }
  return flat.flatMap((n) => {
    const row = byId.get(n.id);
    return row ? [{ row, depth: n.depth, jumlahAnak: jumlahAnak.get(n.id) ?? 0 }] : [];
  });
}

/** Punya leluhur yang dilipat? (rantai induk ditelusuri, guard siklus). */
function leluhurDilipat(
  indukDari: Map<number, number | null>,
  id: number,
  tertutup: Set<string>,
): boolean {
  let cur = indukDari.get(id) ?? null;
  const seen = new Set<number>();
  while (cur != null && !seen.has(cur)) {
    if (tertutup.has(String(cur))) return true;
    seen.add(cur);
    cur = indukDari.get(cur) ?? null;
  }
  return false;
}

/**
 * Barisan pohon yang tampil: filter search/status client-side — node cocok
 * tampil BERSAMA leluhurnya (konteks pohon terjaga); saat memfilter semua
 * cabang dibuka. Tanpa filter, node disembunyikan bila ada leluhur dilipat.
 */
export function saringPohon<T>(
  nodes: readonly PohonNode<T>[],
  opts: {
    search: string;
    /** Nilai select filter halaman ("all" = tanpa filter). */
    status: string;
    tertutup: Set<string>;
  } & PohonAkses<T> & {
      /** Predikat kecocokan baris terhadap search & filter select. */
      cocok: (row: T, searchLower: string, status: string) => boolean;
    },
): PohonNode<T>[] {
  const q = opts.search.trim().toLowerCase();
  const filterAktif = q !== "" || opts.status !== "all";
  const indukDari = new Map(
    nodes.map((n) => [opts.id(n.row), opts.idInduk(n.row)] as const),
  );
  if (!filterAktif)
    return nodes.filter(
      (n) => !leluhurDilipat(indukDari, opts.id(n.row), opts.tertutup),
    );
  const tampil = new Set<number>();
  for (const n of nodes) {
    if (!opts.cocok(n.row, q, opts.status)) continue;
    let cur: number | null = opts.id(n.row);
    const seen = new Set<number>();
    while (cur != null && !seen.has(cur)) {
      seen.add(cur);
      tampil.add(cur);
      cur = indukDari.get(cur) ?? null;
    }
  }
  return nodes.filter((n) => tampil.has(opts.id(n.row)));
}

/**
 * Rows yang boleh jadi induk untuk `idAktif`: semua kecuali diri sendiri &
 * seluruh keturunannya — memilih keturunan sebagai induk membuat siklus
 * (backend belum memvalidasi; pohon tampilan akan kehilangan node).
 */
export function opsiIndukTanpaKeturunan<T>(
  rows: readonly T[],
  akses: PohonAkses<T>,
  idAktif: number | null,
): T[] {
  if (idAktif == null) return [...rows];
  const terlarang = new Set<string>([String(idAktif)]);
  const anakDari = new Map<string, string[]>();
  for (const r of rows) {
    const p = akses.idInduk(r);
    if (p == null) continue;
    const arr = anakDari.get(String(p)) ?? [];
    arr.push(String(akses.id(r)));
    anakDari.set(String(p), arr);
  }
  const stack = [String(idAktif)];
  while (stack.length > 0) {
    const cur = stack.pop() as string;
    for (const c of anakDari.get(cur) ?? []) {
      if (!terlarang.has(c)) {
        terlarang.add(c);
        stack.push(c);
      }
    }
  }
  return rows.filter((r) => !terlarang.has(String(akses.id(r))));
}

/** Sel identitas tree: chevron lipat/buka + indentasi + label + badge "N sub". */
export function SelNamaPohon(props: {
  depth: number;
  /** Isi label — teks sederhana atau dua baris (nama + kode). */
  label: ReactNode;
  jumlahAnak: number;
  terlipat: boolean;
  onToggle: () => void;
  /** Label aksesibilitas tombol chevron (mis. "Lipat sub-kategori X"). */
  ariaLipat: string;
  /** Teks badge pengganti default "{jumlahAnak} sub" (mis. "12 produk"). */
  labelBadge?: string;
}) {
  const punyaAnak = props.jumlahAnak > 0;
  return (
    <div
      className="flex min-w-0 items-center gap-1"
      style={{ paddingLeft: props.depth * INDENT_PX }}
    >
      {punyaAnak ? (
        <button
          type="button"
          onClick={props.onToggle}
          aria-expanded={!props.terlipat}
          aria-label={props.ariaLipat}
          className="inline-flex size-5 shrink-0 items-center justify-center rounded hover:bg-muted"
        >
          {props.terlipat ? (
            <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
          ) : (
            <ChevronDown className="size-4 text-muted-foreground" aria-hidden />
          )}
        </button>
      ) : (
        <span className="size-5 shrink-0" aria-hidden />
      )}
      <span className="min-w-0">{props.label}</span>
      {punyaAnak && (
        <span className="shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
          {props.labelBadge ?? `${props.jumlahAnak} sub`}
        </span>
      )}
    </div>
  );
}
