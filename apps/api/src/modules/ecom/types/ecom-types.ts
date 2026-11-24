/**
 * Tipe & konstanta bisnis modul ECOM (portal toko online) — konstanta
 * konfigurasi, penomoran, peta status & FASADE lintas modul (murni — tanpa
 * Nest/Drizzle/schema DB; guard batas lapisan: types hanya @nexierp/schemas
 * + sesama types).
 *
 * Catatan pemangkasan portofolio: facade PGW (M50), SLS (M14) dan SHP
 * (M55/M58) dihapus bersama modul bisnis terkait — konstanta TOPIC_* dan
 * peta status M24/M56 DIPERTAHANKAN sebagai dokumentasi kontrak integrasi
 * asinkron (outbox) bila modul tersebut hidup kembali.
 */
import type {
  EcomOpsiKirimView,
  AtpItemView,
} from "@nexierp/schemas";

/* ------------------------------------------------------------------ */
/* Identitas modul                                                     */
/* ------------------------------------------------------------------ */

/** moduleKey DB modul ECOM (core_modules.key — podman/seed-ecom-core.sql). */
export const ECOM_MODULE_KEY = "ecom";

/** doc_name penomoran WO (nomor pesanan web) — seed §2. */
export const DOC_ECOM_WEB_ORDER = "web_order";

/* ------------------------------------------------------------------ */
/* Kebijakan katalog & harga                                           */
/* ------------------------------------------------------------------ */

/** Staleness maksimum cache ketersediaan (F02 — M22/M23 read-through). */
export const CACHE_STALE_MS = 5 * 60_000;
/** Nilai CFG-ECOM-15 sah (kebijakan tarif kirim — satu jalur fallback). */
export const OPSI_CFG_FALLBACK_SHIP = ["BLOKIR", "FLAT", "GRATIS"] as const;
export type OpsiCfgFallbackShip = (typeof OPSI_CFG_FALLBACK_SHIP)[number];
/** Nilai CFG-ECOM-02 sah (kosakata metode pembayaran — SATU SUMBER). */
export const OPSI_CFG_BAYAR = ["TRANSFER_MANUAL", "MIDTRANS", "KOMBINASI"] as const;
export type OpsiCfgBayar = (typeof OPSI_CFG_BAYAR)[number];

/**
 * Ongkir fallback non-live (CFG-ECOM-15 FLAT/GRATIS — tanpa harga palsu).
 * Nominal flat belum punya param CFG ter-seed; FLAT memakai 0. GRATIS = 0.
 */
export const ONGKIR_FALLBACK_FLAT = 0;

/* ------------------------------------------------------------------ */
/* Gudang kirim web (env — asal fisik pengiriman pesanan web)          */
/* ------------------------------------------------------------------ */

/**
 * Id gudang INV tujuan pemenuhan pesanan web — env `ECOM_ID_INV_GUDANG`;
 * 0/absen = belum dikonfigurasi (baca via shared/asal-kirim `idGudangWeb`).
 */
export const ENV_ECOM_ID_INV_GUDANG = "ECOM_ID_INV_GUDANG";

/* ------------------------------------------------------------------ */
/* Topic outbox konsumen & penerbit — DOKUMENTASI integrasi asinkron   */
/* ------------------------------------------------------------------ */

/**
 * Topic outbox yang DIPOLL ECOM (M52/M56/M24 — pemakai pertama). Poller
 * (dulu poll-outbox.service) dihapus bersama modul sumbernya; kontrak
 * topic dipertahankan sebagai dokumentasi.
 */
export const TOPIC_POLL_ECOM = [
  "pgw.transaksi.status",
  "shipment.order.status",
  "sls.so.status",
] as const;

/** Topic outbox keluar ECOM → ACC transfer manual/refund (M15 — fallback). */
export const TOPIC_ACC_PEMBAYARAN_MANUAL = "acc.pembayaran.manual";

/** Topic keluar PGW → ECOM (M52). */
export const TOPIC_PGW_STATUS = "pgw.transaksi.status";
/** Topic keluar SHP → ECOM (M56). */
export const TOPIC_SHP_STATUS = "shipment.order.status";
/** Topic keluar SLS → ECOM (M24). */
export const TOPIC_SLS_SO_STATUS = "sls.so.status";

/* ------------------------------------------------------------------ */
/* FASADE lintas modul — kontrak janji antar modul (pola POS facade)   */
/*                                                                     */
/* Interface di sini TIDAK mengimpor file modul pemilik (guard batas    */
/* lapisan: lintas modul hanya token Symbol dari file tokens pemilik);  */
/* parameter ctx memakai bentuk struktural minimal yang dipenuhi        */
/* MutationContext semua modul ({actor, actorName?, ipAddress?, ...}).  */
/* ------------------------------------------------------------------ */

/** Konteks mutasi struktural minimal — dipenuhi MutationContext ECOM. */
export interface MutationCtxMinimal {
  actor: { id: number; username: string } | null;
  actorName?: string;
  ipAddress?: string;
  userAgent?: string;
}

/**
 * Facade ATP INV (M22) — implementasi nyata `SaldoService.atp` (alias
 * `INV_ATP_SERVICE`): input CSV id produk, jawaban ketersediaan per produk.
 */
export interface InvAtpFacade {
  atp(produkIdsRaw: string | undefined): Promise<AtpItemView[]>;
}

/**
 * Facade master wilayah CORE (token CORE_WILAYAH_SERVICE) — baca-saja
 * kaskade portal (alamat/checkout tamu). Query transparan (Page query
 * controller: page/limit/search/filter[parent]).
 */
export interface CoreWilayahFacade {
  listProvinsi(query: unknown): Promise<{ data: unknown[]; meta?: unknown }>;
  listKota(query: unknown): Promise<{ data: unknown[]; meta?: unknown }>;
  listKecamatan(query: unknown): Promise<{ data: unknown[]; meta?: unknown }>;
  listKelurahan(query: unknown): Promise<{ data: unknown[]; meta?: unknown }>;
}

/* ------------------------------------------------------------------ */
/* Snapshot opsi kirim beku (jsonb opsi_kirim pesanan web)              */
/* ------------------------------------------------------------------ */

/** Bentuk jsonb `opsi_kirim` pesanan web — snapshot display checkout. */
export interface OpsiKirimSnapshot {
  /** Satu jalur tarif: FALLBACK CFG-ECOM-15 (FLAT/GRATIS). */
  sumber: "FALLBACK";
  /** Mode fallback: FLAT / GRATIS. */
  modeFallback?: OpsiCfgFallbackShip;
  kalkulasiRef: string;
  /** Opsi yang tersedia saat pratinjau (harga BEKU utk display). */
  opsi: EcomOpsiKirimView["opsi"];
  /** Opsi terpilih saat checkout (recompute harga FINAL server). */
  dipilih?: EcomOpsiKirimView["opsi"][number] | null;
}

/** Hasil keputusan ongkir checkout — konsumsi service checkout. */
export interface HasilOngkirCheckout {
  ongkir: number;
  kalkulasiRef: string | null;
  opsiRef: string | null;
  snapshot: OpsiKirimSnapshot;
}

/* ------------------------------------------------------------------ */
/* Identitas pembeli portal (member JWT / tamu perangkat)              */
/* ------------------------------------------------------------------ */

/**
 * Identitas pembeli portal yang sudah disetel — member (JWT core
 * autoprovision) ATAU tamu (header x-device-key, CFG-ECOM-01 = TAMU).
 */
export interface IdentitasPembeli {
  /** Baris ecom_member — NULL bila tamu. */
  idEcomMember: number | null;
  email: string | null;
  nama: string | null;
  /** Sesi perangkat tamu (x-device-key); member punya null. */
  sesiRef: string | null;
}

/** Peta transisi M24 — status SO SLS → status pesanan web (§4.2). */
export const PETA_STATUS_SO_KE_PESANAN: Record<string, StatusPesananWebTarget> = {
  TERKONFIRMASI: "DIPROSES",
  DIBATALKAN: "DIBATALKAN",
  SELESAI: "SELESAI",
};

/** Peta transisi M56 — status order kurir SHP → status pesanan web. */
export const PETA_STATUS_SHIP_KE_PESANAN: Record<string, StatusPesananWebTarget> = {
  DALAM_PERJALANAN: "DIKIRIM",
  DIKEMBALIKAN: "DIKIRIM",
  TERKIRIM: "SELESAI",
  DIBATALKAN: "DIBATALKAN",
};

/** Alias target status pesanan web (dari enum paket). */
export type StatusPesananWebTarget =
  | "MENUNGGU_PEMBAYARAN"
  | "DIBAYAR"
  | "DIPROSES"
  | "DIKIRIM"
  | "SELESAI"
  | "DIBATALKAN"
  | "REFUND";
