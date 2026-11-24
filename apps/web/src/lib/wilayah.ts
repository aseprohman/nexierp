"use client";

/**
 * LIBRARY WILAYAH (frontend) — SATU jalur lookup referensi wilayah Indonesia
 * (CORE `/system/wilayah`; master lintas modul 38 provinsi / 514 kota /
 * 7.285 kecamatan / 83.762 kelurahan + kode pos).
 *
 * Dipakai picker alamat berjenjang (SHP kalkulasi/lokasi sekarang, ECOM
 * alamat member nanti): Provinsi → Kota → Kecamatan → Kelurahan; pilih
 * kelurahan menghasilkan `kodePos` resmi Pos Indonesia.
 *
 * ATURAN:
 * - Tipe HANYA `import type` dari `@nexierp/schemas` (guard satu sumber
 *   G6/G7) — view cermin controller lookup (core/wilayah.ts).
 * - Dua mode konsumsi: (1) picker alamat TANPA pagination UI `limit` 200
 *   (maks kontrak) cukup untuk satu induk (kota per provinsi / kecamatan
 *   per kota / kelurahan per kecamatan semuanya < 200); (2) explorer 4
 *   panel halaman "Referensi Wilayah" CORE ber-paginasi server penuh
 *   (`fetchWilayah*Page` + `useWilayah*Page`).
 * - `search` server (dipakai debounce 300 ms di hooks).
 * - Filter induk WAJIB untuk kota/kecamatan/kelurahan (server 400 VAL-400
 *   bila kosong) — hooks baru mengaktifkan query (`enabled`) saat parent
 *   sudah dipilih; TIDAK ADA fetch anak sebelum parent terpilih.
 * - Data referensi stabil → `staleTime` 1 jam.
 * - Endpoint butuh SET permission `system.wilayah` (JWT) — 403 HARUS jatuh
 *   ramah: pemanggil menampilkan input kode pos manual (lihat
 *   `apakahWilayahTerlarang`), jangan hard-gate halaman.
 * - MUTASI ADMIN (CRUD per level, folder backend `wilayah_admin` — SET
 *   `system.wilayah_admin`, terpisah dari lookup baca): 12 route POST/
 *   PATCH/DELETE `/system/wilayah/{level}` dengan optimistic locking
 *   `version` dari view baris (tanpa fetch tambahan) + hooks mutasi yang
 *   meng-invalidate kunci query explorer/lookup terkait; error bisnis
 *   berkode WLY-001…005 dipetakan `pesanErrorWly` ke pesan Indonesia.
 */

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";

import { ApiEnvelope, ApiError, apiData, apiRequest } from "@/lib/api-client";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { KODE_ERROR_WLY } from "@nexierp/schemas";
import type {
  WilayahKecamatanBuat,
  WilayahKecamatanUbah,
  WilayahKecamatanView,
  WilayahKelurahanBuat,
  WilayahKelurahanLengkapView,
  WilayahKelurahanUbah,
  WilayahKelurahanView,
  WilayahKotaBuat,
  WilayahKotaUbah,
  WilayahKotaView,
  WilayahProvinsiBuat,
  WilayahProvinsiUbah,
  WilayahProvinsiView,
} from "@nexierp/schemas";

/** Batas halaman lookup — maks kontrak endpoint (filter induk membatasi baris). */
export const WILAYAH_LOOKUP_LIMIT = 200;

/** Ukuran halaman explorer 4 panel (halaman referensi wilayah CORE). */
export const WILAYAH_EXPLORER_LIMIT = 20;

const PATH = "/system/wilayah";

/** Susun query `?page&limit&search&sort&filter[k]=v` — kosong dibuang. */
function qs(params: {
  page?: number;
  limit?: number;
  search?: string;
  sort?: string;
  filters?: Record<string, string | number | undefined>;
}): string {
  const parts: string[] = [];
  if (params.page !== undefined) parts.push(`page=${String(params.page)}`);
  if (params.limit !== undefined) parts.push(`limit=${String(params.limit)}`);
  if (params.search) parts.push(`search=${encodeURIComponent(params.search)}`);
  if (params.sort) parts.push(`sort=${encodeURIComponent(params.sort)}`);
  for (const [k, v] of Object.entries(params.filters ?? {})) {
    if (v === undefined || v === null || v === "") continue;
    parts.push(`filter[${encodeURIComponent(k)}]=${encodeURIComponent(String(v))}`);
  }
  return parts.length > 0 ? `?${parts.join("&")}` : "";
}

/** 403 (SET system.wilayah belum dipasang) → picker jatuh ke input manual. */
export function apakahWilayahTerlarang(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403;
}

/* ------------------------------------------------------------------ */
/* Fetchers — amplop `{data, meta}` di-unwrap; picker tak pakai meta   */
/* ------------------------------------------------------------------ */

/** Halaman provinsi (38 baris) — `?search` ILIKE nama. */
export async function fetchWilayahProvinsi(
  params: { search?: string; page?: number; limit?: number } = {},
): Promise<WilayahProvinsiView[]> {
  const env = await apiRequest<WilayahProvinsiView[]>(
    `${PATH}/provinsi${qs({ page: params.page ?? 1, limit: params.limit ?? WILAYAH_LOOKUP_LIMIT, search: params.search })}`,
  );
  return Array.isArray(env.data) ? env.data : [];
}

/** Halaman kota/kabupaten dalam SATU provinsi — filter induk WAJIB. */
export async function fetchWilayahKota(
  params: { idProvinsi: number; search?: string; page?: number; limit?: number },
): Promise<WilayahKotaView[]> {
  const env = await apiRequest<WilayahKotaView[]>(
    `${PATH}/kota${qs({
      page: params.page ?? 1,
      limit: params.limit ?? WILAYAH_LOOKUP_LIMIT,
      search: params.search,
      filters: { idProvinsi: params.idProvinsi },
    })}`,
  );
  return Array.isArray(env.data) ? env.data : [];
}

/** Halaman kecamatan dalam SATU kota — filter induk WAJIB. */
export async function fetchWilayahKecamatan(
  params: { idKota: number; search?: string; page?: number; limit?: number },
): Promise<WilayahKecamatanView[]> {
  const env = await apiRequest<WilayahKecamatanView[]>(
    `${PATH}/kecamatan${qs({
      page: params.page ?? 1,
      limit: params.limit ?? WILAYAH_LOOKUP_LIMIT,
      search: params.search,
      filters: { idKota: params.idKota },
    })}`,
  );
  return Array.isArray(env.data) ? env.data : [];
}

/** Halaman kelurahan dalam SATU kecamatan — filter induk WAJIB (kode pos opsional persis). */
export async function fetchWilayahKelurahan(
  params: { idKecamatan: number; search?: string; kodePos?: string; page?: number; limit?: number },
): Promise<WilayahKelurahanView[]>;
/** Satu kelurahan + rantai lengkap (kecamatan/kota/provinsi + kode). */
export async function fetchWilayahKelurahan(
  id: number,
): Promise<WilayahKelurahanLengkapView>;
export async function fetchWilayahKelurahan(
  arg: number | { idKecamatan: number; search?: string; kodePos?: string; page?: number; limit?: number },
): Promise<WilayahKelurahanView[] | WilayahKelurahanLengkapView> {
  if (typeof arg === "number") {
    const env = await apiRequest<WilayahKelurahanLengkapView>(`${PATH}/kelurahan/${arg}`);
    return env.data;
  }
  const env = await apiRequest<WilayahKelurahanView[]>(
    `${PATH}/kelurahan${qs({
      page: arg.page ?? 1,
      limit: arg.limit ?? WILAYAH_LOOKUP_LIMIT,
      search: arg.search,
      filters: { idKecamatan: arg.idKecamatan, kodePos: arg.kodePos },
    })}`,
  );
  return Array.isArray(env.data) ? env.data : [];
}

/* ------------------------------------------------------------------ */
/* Hooks react-query — enabled saat parent terpilih; staleTime 1 jam   */
/* ------------------------------------------------------------------ */

const STALE_WILAYAH = 60 * 60 * 1000; // data referensi stabil — 1 jam

/** Search param hooks — sudah di-debounce 300 ms di sini (pemanggil bebas). */
function useDebouncedSearch(search: string | undefined): string {
  return useDebouncedValue(search ?? "", 300).trim();
}

/** Provinsi — selalu enabled (akar picker). Key `["wilayah","provinsi",search]`. */
export function useWilayahProvinsi(search?: string) {
  const q = useDebouncedSearch(search);
  return useQuery({
    queryKey: ["wilayah", "provinsi", q],
    queryFn: () => fetchWilayahProvinsi({ search: q || undefined }),
    staleTime: STALE_WILAYAH,
  });
}

/** Kota dalam provinsi — enabled HANYA saat `idProvinsi` terpilih. */
export function useWilayahKota(idProvinsi: number | null, search?: string) {
  const q = useDebouncedSearch(search);
  return useQuery({
    queryKey: ["wilayah", "kota", idProvinsi, q],
    queryFn: () => fetchWilayahKota({ idProvinsi: idProvinsi!, search: q || undefined }),
    enabled: idProvinsi != null,
    staleTime: STALE_WILAYAH,
  });
}

/** Kecamatan dalam kota — enabled HANYA saat `idKota` terpilih. */
export function useWilayahKecamatan(idKota: number | null, search?: string) {
  const q = useDebouncedSearch(search);
  return useQuery({
    queryKey: ["wilayah", "kecamatan", idKota, q],
    queryFn: () => fetchWilayahKecamatan({ idKota: idKota!, search: q || undefined }),
    enabled: idKota != null,
    staleTime: STALE_WILAYAH,
  });
}

/** Kelurahan dalam kecamatan — enabled HANYA saat `idKecamatan` terpilih. */
export function useWilayahKelurahan(
  idKecamatan: number | null,
  search?: string,
  kodePos?: string,
) {
  const q = useDebouncedSearch(search);
  return useQuery({
    queryKey: ["wilayah", "kelurahan", idKecamatan, q, kodePos ?? ""],
    queryFn: () =>
      fetchWilayahKelurahan({
        idKecamatan: idKecamatan!,
        search: q || undefined,
        kodePos: kodePos || undefined,
      }),
    enabled: idKecamatan != null,
    staleTime: STALE_WILAYAH,
  });
}

/** Rantai lengkap satu kelurahan — enabled saat `id` ada (detail/konfirmasi alamat). */
export function useWilayahKelurahanLengkap(id: number | null) {
  return useQuery({
    queryKey: ["wilayah", "kelurahan-lengkap", id],
    queryFn: () => fetchWilayahKelurahan(id!),
    enabled: id != null,
    staleTime: STALE_WILAYAH,
  });
}

/* ================================================================== */
/* Explorer ber-paginasi SERVER — halaman "Referensi Wilayah" (CORE)   */
/* ================================================================== */

/**
 * Hasil halaman explorer — sumber angka = `meta` amplop backend (pola
 * `toPage` modul PUR): `{rows, total, page, totalPages}`.
 */
export interface WilayahPaged<T> {
  rows: T[];
  total: number;
  totalPages: number;
  page: number;
}

function toPage<T>(env: ApiEnvelope<T[]>): WilayahPaged<T> {
  const rows = Array.isArray(env.data) ? env.data : [];
  return {
    rows,
    total: env.meta?.total ?? rows.length,
    totalPages: env.meta?.totalPages ?? 1,
    page: env.meta?.page ?? 1,
  };
}

/** Parameter halaman explorer — `sort` opsional (default server: asc `nama`). */
export interface WilayahPagedParams {
  page?: number;
  limit?: number;
  search?: string;
  sort?: string;
}

/* ------------------- Fetchers ber-paginasi ------------------------- */

/** Halaman provinsi — `?page&limit&search&sort` STD-04. */
export async function fetchWilayahProvinsiPage(
  params: WilayahPagedParams = {},
): Promise<WilayahPaged<WilayahProvinsiView>> {
  const env = await apiRequest<WilayahProvinsiView[]>(
    `${PATH}/provinsi${qs({
      page: params.page ?? 1,
      limit: params.limit ?? WILAYAH_EXPLORER_LIMIT,
      search: params.search,
      sort: params.sort,
    })}`,
  );
  return toPage(env);
}

/** Halaman kota/kabupaten dalam SATU provinsi — filter induk WAJIB. */
export async function fetchWilayahKotaPage(
  params: WilayahPagedParams & { idProvinsi: number },
): Promise<WilayahPaged<WilayahKotaView>> {
  const env = await apiRequest<WilayahKotaView[]>(
    `${PATH}/kota${qs({
      page: params.page ?? 1,
      limit: params.limit ?? WILAYAH_EXPLORER_LIMIT,
      search: params.search,
      sort: params.sort,
      filters: { idProvinsi: params.idProvinsi },
    })}`,
  );
  return toPage(env);
}

/** Halaman kecamatan dalam SATU kota — filter induk WAJIB. */
export async function fetchWilayahKecamatanPage(
  params: WilayahPagedParams & { idKota: number },
): Promise<WilayahPaged<WilayahKecamatanView>> {
  const env = await apiRequest<WilayahKecamatanView[]>(
    `${PATH}/kecamatan${qs({
      page: params.page ?? 1,
      limit: params.limit ?? WILAYAH_EXPLORER_LIMIT,
      search: params.search,
      sort: params.sort,
      filters: { idKota: params.idKota },
    })}`,
  );
  return toPage(env);
}

/** Halaman kelurahan dalam SATU kecamatan — filter induk WAJIB (kode pos opsional persis). */
export async function fetchWilayahKelurahanPage(
  params: WilayahPagedParams & { idKecamatan: number; kodePos?: string },
): Promise<WilayahPaged<WilayahKelurahanView>> {
  const env = await apiRequest<WilayahKelurahanView[]>(
    `${PATH}/kelurahan${qs({
      page: params.page ?? 1,
      limit: params.limit ?? WILAYAH_EXPLORER_LIMIT,
      search: params.search,
      sort: params.sort,
      filters: { idKecamatan: params.idKecamatan, kodePos: params.kodePos },
    })}`,
  );
  return toPage(env);
}

/**
 * Satu kelurahan + rantai lengkap 4 level (nama + kode provinsi/kota/
 * kecamatan + kode pos) — alias eksplisit overload `fetchWilayahKelurahan(id)`
 * untuk dialog Detail explorer.
 */
export async function fetchWilayahKelurahanLengkap(
  id: number,
): Promise<WilayahKelurahanLengkapView> {
  return fetchWilayahKelurahan(id);
}

/* ------------------- Hooks halaman explorer ------------------------ */

/**
 * staleTime explorer 5 menit — lebih pendek dari lookup (1 jam) karena data
 * halaman dipaging aktif oleh user (pindah halaman tetap hemat via
 * `keepPreviousData`: baris tidak flicker saat ganti halaman/filter).
 */
const STALE_WILAYAH_EXPLORER = 5 * 60 * 1000;

/** Halaman provinsi — key granular `["wilayah","provinsi","page",page,limit,q,sort]`. */
export function useWilayahProvinsiPage(params: WilayahPagedParams = {}) {
  const q = useDebouncedSearch(params.search);
  const page = params.page ?? 1;
  const limit = params.limit ?? WILAYAH_EXPLORER_LIMIT;
  return useQuery({
    queryKey: ["wilayah", "provinsi", "page", page, limit, q, params.sort ?? ""],
    queryFn: () =>
      fetchWilayahProvinsiPage({ page, limit, search: q || undefined, sort: params.sort }),
    placeholderData: keepPreviousData,
    staleTime: STALE_WILAYAH_EXPLORER,
  });
}

/** Halaman kota/kabupaten — enabled HANYA saat `idProvinsi` terpilih. */
export function useWilayahKotaPage(
  params: WilayahPagedParams & { idProvinsi: number | null },
) {
  const q = useDebouncedSearch(params.search);
  const page = params.page ?? 1;
  const limit = params.limit ?? WILAYAH_EXPLORER_LIMIT;
  return useQuery({
    queryKey: [
      "wilayah",
      "kota",
      "page",
      params.idProvinsi,
      page,
      limit,
      q,
      params.sort ?? "",
    ],
    queryFn: () =>
      fetchWilayahKotaPage({
        idProvinsi: params.idProvinsi!,
        page,
        limit,
        search: q || undefined,
        sort: params.sort,
      }),
    enabled: params.idProvinsi != null,
    placeholderData: keepPreviousData,
    staleTime: STALE_WILAYAH_EXPLORER,
  });
}

/** Halaman kecamatan — enabled HANYA saat `idKota` terpilih. */
export function useWilayahKecamatanPage(
  params: WilayahPagedParams & { idKota: number | null },
) {
  const q = useDebouncedSearch(params.search);
  const page = params.page ?? 1;
  const limit = params.limit ?? WILAYAH_EXPLORER_LIMIT;
  return useQuery({
    queryKey: [
      "wilayah",
      "kecamatan",
      "page",
      params.idKota,
      page,
      limit,
      q,
      params.sort ?? "",
    ],
    queryFn: () =>
      fetchWilayahKecamatanPage({
        idKota: params.idKota!,
        page,
        limit,
        search: q || undefined,
        sort: params.sort,
      }),
    enabled: params.idKota != null,
    placeholderData: keepPreviousData,
    staleTime: STALE_WILAYAH_EXPLORER,
  });
}

/** Halaman kelurahan — enabled HANYA saat `idKecamatan` terpilih (`kodePos` opsional). */
export function useWilayahKelurahanPage(
  params: WilayahPagedParams & { idKecamatan: number | null; kodePos?: string },
) {
  const q = useDebouncedSearch(params.search);
  const page = params.page ?? 1;
  const limit = params.limit ?? WILAYAH_EXPLORER_LIMIT;
  return useQuery({
    queryKey: [
      "wilayah",
      "kelurahan",
      "page",
      params.idKecamatan,
      params.kodePos ?? "",
      page,
      limit,
      q,
      params.sort ?? "",
    ],
    queryFn: () =>
      fetchWilayahKelurahanPage({
        idKecamatan: params.idKecamatan!,
        kodePos: params.kodePos || undefined,
        page,
        limit,
        search: q || undefined,
        sort: params.sort,
      }),
    enabled: params.idKecamatan != null,
    placeholderData: keepPreviousData,
    staleTime: STALE_WILAYAH_EXPLORER,
  });
}

/* ================================================================== */
/* MUTASI ADMIN — CRUD per level (backend folder `wilayah_admin`)      */
/* ================================================================== */

/**
 * Level wilayah — pemeta peta invalidasi & prop `level` dialog form generik
 * halaman Referensi Wilayah (SET `system.wilayah_admin` untuk semua tulis).
 */
export type LevelWilayah = "provinsi" | "kota" | "kecamatan" | "kelurahan";

/**
 * Peta kunci query yang di-invalidasi per level mutasi (prefix match —
 * mencakup key halaman explorer `["wilayah",<level>,"page",…]` DAN key
 * lookup picker `["wilayah",<level>,…]`). Selain level bersangkutan, rantai
 * turunan ikut di-invalidasi: view anak menyimpan nama induk ter-
 * denormalisasi (kota→provinsiNama, kecamatan→kotaNama, kelurahan→
 * kecamatanNama) dan `kelurahan-lengkap` memuat rantai 4 level — semua bisa
 * basi setelah rename/hapus di atasnya.
 */
const KUNCI_INVALIDASI_WILAYAH: Record<LevelWilayah, string[][]> = {
  provinsi: [
    ["wilayah", "provinsi"],
    ["wilayah", "kota"],
    ["wilayah", "kelurahan-lengkap"],
  ],
  kota: [
    ["wilayah", "kota"],
    ["wilayah", "kecamatan"],
    ["wilayah", "kelurahan-lengkap"],
  ],
  kecamatan: [
    ["wilayah", "kecamatan"],
    ["wilayah", "kelurahan"],
    ["wilayah", "kelurahan-lengkap"],
  ],
  kelurahan: [["wilayah", "kelurahan"], ["wilayah", "kelurahan-lengkap"]],
};

/** Invalidasi semua kunci prefix terkait satu mutasi (pola hooks PUR). */
function invalidateWilayah(qc: QueryClient, level: LevelWilayah) {
  for (const key of KUNCI_INVALIDASI_WILAYAH[level]) {
    void qc.invalidateQueries({ queryKey: key });
  }
}

/**
 * Pesan error ramah mutasi admin wilayah — map kode WLY (problem+json) ke
 * bahasa Indonesia: WLY-002 versi bentrok → ajakan muat ulang; WLY-003
 * masih terpakai & WLY-001 param/prefix → detail server (menjelaskan child
 * mana / aturan prefix yang dilanggar); WLY-004 kode duplikat; WLY-005
 * tidak ditemukan. Selain WLY → pesan server/pesan generik.
 */
export function pesanErrorWly(e: unknown): string {
  if (!(e instanceof ApiError)) {
    return e instanceof Error ? e.message : "Terjadi kesalahan tak terduga.";
  }
  switch (e.code) {
    case KODE_ERROR_WLY.PARAM_TIDAK_SAH:
      // Detail server penting: prefix kode ≠ induk / kode dipakai child.
      return e.message || "Data tidak sah — periksa kode & induknya.";
    case KODE_ERROR_WLY.VERSI_BENTROK:
      return "Data diubah orang lain — muat ulang halaman lalu coba lagi.";
    case KODE_ERROR_WLY.TERPAKAI:
      return e.message || "Masih dipakai wilayah di bawahnya — hapus child dulu.";
    case KODE_ERROR_WLY.KODE_DUPLIKAT:
      return "Kode sudah dipakai wilayah lain.";
    case KODE_ERROR_WLY.TIDAK_DITEMUKAN:
      return "Wilayah tidak ditemukan — mungkin sudah dihapus. Muat ulang halaman.";
    default:
      return e.message;
  }
}

/* ------------------- Mutator HTTP (12 route tulis) ------------------ */

/** POST /system/wilayah/provinsi — buat provinsi (kode 2 digit) → view provinsi. */
export async function createWilayahProvinsi(
  input: WilayahProvinsiBuat,
): Promise<WilayahProvinsiView> {
  return apiData<WilayahProvinsiView>(`${PATH}/provinsi`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/** PATCH /system/wilayah/provinsi/:id — `input` sudah memuat `version` (STD-07). */
export async function updateWilayahProvinsi(
  id: number,
  input: WilayahProvinsiUbah,
): Promise<WilayahProvinsiView> {
  return apiData<WilayahProvinsiView>(`${PATH}/provinsi/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

/** DELETE /system/wilayah/provinsi/:id — soft delete, body {version}; 409 WLY-003 bila punya child. */
export async function deleteWilayahProvinsi(
  id: number,
  version: number,
): Promise<{ ok: true }> {
  return apiData<{ ok: true }>(`${PATH}/provinsi/${id}`, {
    method: "DELETE",
    body: JSON.stringify({ version }),
  });
}

/** POST /system/wilayah/kota — buat kota/kabupaten (kode 4 digit + jenis + provinsi). */
export async function createWilayahKota(
  input: WilayahKotaBuat,
): Promise<WilayahKotaView> {
  return apiData<WilayahKotaView>(`${PATH}/kota`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/** PATCH /system/wilayah/kota/:id — ubah kota (nama/jenis/kode; version wajib). */
export async function updateWilayahKota(
  id: number,
  input: WilayahKotaUbah,
): Promise<WilayahKotaView> {
  return apiData<WilayahKotaView>(`${PATH}/kota/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

/** DELETE /system/wilayah/kota/:id — soft delete, body {version}. */
export async function deleteWilayahKota(
  id: number,
  version: number,
): Promise<{ ok: true }> {
  return apiData<{ ok: true }>(`${PATH}/kota/${id}`, {
    method: "DELETE",
    body: JSON.stringify({ version }),
  });
}

/** POST /system/wilayah/kecamatan — buat kecamatan (kode 6 digit + kota). */
export async function createWilayahKecamatan(
  input: WilayahKecamatanBuat,
): Promise<WilayahKecamatanView> {
  return apiData<WilayahKecamatanView>(`${PATH}/kecamatan`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/** PATCH /system/wilayah/kecamatan/:id — ubah kecamatan (version wajib). */
export async function updateWilayahKecamatan(
  id: number,
  input: WilayahKecamatanUbah,
): Promise<WilayahKecamatanView> {
  return apiData<WilayahKecamatanView>(`${PATH}/kecamatan/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

/** DELETE /system/wilayah/kecamatan/:id — soft delete, body {version}. */
export async function deleteWilayahKecamatan(
  id: number,
  version: number,
): Promise<{ ok: true }> {
  return apiData<{ ok: true }>(`${PATH}/kecamatan/${id}`, {
    method: "DELETE",
    body: JSON.stringify({ version }),
  });
}

/** POST /system/wilayah/kelurahan — buat kelurahan/desa (kode 10 digit + kodePos opsional). */
export async function createWilayahKelurahan(
  input: WilayahKelurahanBuat,
): Promise<WilayahKelurahanView> {
  return apiData<WilayahKelurahanView>(`${PATH}/kelurahan`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/** PATCH /system/wilayah/kelurahan/:id — ubah kelurahan; `kodePos: null` = hapus kode pos. */
export async function updateWilayahKelurahan(
  id: number,
  input: WilayahKelurahanUbah,
): Promise<WilayahKelurahanView> {
  return apiData<WilayahKelurahanView>(`${PATH}/kelurahan/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

/** DELETE /system/wilayah/kelurahan/:id — soft delete, body {version}. */
export async function deleteWilayahKelurahan(
  id: number,
  version: number,
): Promise<{ ok: true }> {
  return apiData<{ ok: true }>(`${PATH}/kelurahan/${id}`, {
    method: "DELETE",
    body: JSON.stringify({ version }),
  });
}

/* ------------------- Hooks mutasi (invalidasi granular) ------------- */

/** Buat provinsi — sukses meng-invalidate kunci provinsi + turunannya. */
export function useCreateWilayahProvinsi() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: createWilayahProvinsi,
    onSuccess: () => invalidateWilayah(qc, "provinsi"),
  });
}

/** Ubah provinsi — invalidasi sama dengan buat (view anak memuat nama induk). */
export function useUpdateWilayahProvinsi() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: number; input: WilayahProvinsiUbah }) =>
      updateWilayahProvinsi(id, input),
    onSuccess: () => invalidateWilayah(qc, "provinsi"),
  });
}

/** Hapus provinsi (soft) — invalidasi sama; 409 WLY-003 bila punya kota hidup. */
export function useDeleteWilayahProvinsi() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, version }: { id: number; version: number }) =>
      deleteWilayahProvinsi(id, version),
    onSuccess: () => invalidateWilayah(qc, "provinsi"),
  });
}

/** Buat kota/kabupaten — invalidasi kunci kota + kecamatan + rantai lengkap. */
export function useCreateWilayahKota() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: createWilayahKota,
    onSuccess: () => invalidateWilayah(qc, "kota"),
  });
}

/** Ubah kota — invalidasi sama dengan buat (view kecamatan memuat kotaNama). */
export function useUpdateWilayahKota() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: number; input: WilayahKotaUbah }) =>
      updateWilayahKota(id, input),
    onSuccess: () => invalidateWilayah(qc, "kota"),
  });
}

/** Hapus kota (soft) — invalidasi sama; 409 WLY-003 bila punya kecamatan hidup. */
export function useDeleteWilayahKota() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, version }: { id: number; version: number }) =>
      deleteWilayahKota(id, version),
    onSuccess: () => invalidateWilayah(qc, "kota"),
  });
}

/** Buat kecamatan — invalidasi kunci kecamatan + kelurahan + rantai lengkap. */
export function useCreateWilayahKecamatan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: createWilayahKecamatan,
    onSuccess: () => invalidateWilayah(qc, "kecamatan"),
  });
}

/** Ubah kecamatan — invalidasi sama dengan buat (view kelurahan memuat kecamatanNama). */
export function useUpdateWilayahKecamatan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: number; input: WilayahKecamatanUbah }) =>
      updateWilayahKecamatan(id, input),
    onSuccess: () => invalidateWilayah(qc, "kecamatan"),
  });
}

/** Hapus kecamatan (soft) — invalidasi sama; 409 WLY-003 bila punya kelurahan hidup. */
export function useDeleteWilayahKecamatan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, version }: { id: number; version: number }) =>
      deleteWilayahKecamatan(id, version),
    onSuccess: () => invalidateWilayah(qc, "kecamatan"),
  });
}

/** Buat kelurahan/desa — invalidasi kunci kelurahan + rantai lengkap. */
export function useCreateWilayahKelurahan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: createWilayahKelurahan,
    onSuccess: () => invalidateWilayah(qc, "kelurahan"),
  });
}

/** Ubah kelurahan — invalidasi sama dengan buat (view lengkap memuat barisnya sendiri). */
export function useUpdateWilayahKelurahan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: number; input: WilayahKelurahanUbah }) =>
      updateWilayahKelurahan(id, input),
    onSuccess: () => invalidateWilayah(qc, "kelurahan"),
  });
}

/** Hapus kelurahan (soft) — invalidasi sama. */
export function useDeleteWilayahKelurahan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, version }: { id: number; version: number }) =>
      deleteWilayahKelurahan(id, version),
    onSuccess: () => invalidateWilayah(qc, "kelurahan"),
  });
}
