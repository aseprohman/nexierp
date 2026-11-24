/**
 * Token injection lintas-modul INVENTORY — pola `sls-tokens.ts`/`shp-tokens.ts`.
 * Nilai = Symbol stabil; provider alias hidup di `inv.module.ts`. Modul lain
 * (ECOM — kontrak M22/M23 ketersediaan katalog) memanggil service INV
 * in-process via token TANPA import klas konkret (anti siklus NestJS).
 */

/**
 * Facade `SaldoService.atp` — jawaban ketersediaan (M22/IN-07): input CSV id
 * produk INV (maks 200), keluaran `AtpItemView[]` (qty_tersedia sesuai
 * CFG-INV-13; produk tanpa jejak stok → selaluTersedia). Konsumen ECOM
 * memakai jawaban ini utk cache ketersediaan katalog
 * (`qty_tersedia_cache` — staleness ≤ 5 menit, F02) dan validasi
 * keranjang/checkout. M23 event stok→ECOM belum ada penerbitnya — refresh
 * on-read saja (fallback, keputusan integrasi).
 */
export const INV_ATP_SERVICE = Symbol("INV_ATP_SERVICE");
