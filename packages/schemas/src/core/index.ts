// Barrel domain CORE — satu sumber kebenaran validasi backend NestJS & tipe frontend.
// Model RBAC v2 route-centric: permission code "{modul}.{fitur}.{method}",
// registry endpoint di core_routes, multi-role per user.

export * from "./common";
export * from "./enums";
export * from "./routes";
export * from "./iam";
export * from "./auth";
export * from "./users";
export * from "./roles";
export * from "./rbac";
export * from "./security";
export * from "./sessions";
export * from "./audit";
export * from "./environment";
export * from "./outbox";
export * from "./files";
// Cluster aplikasi (ddl/55-core-cluster.sql — klasifikasi modul per cluster:
// SEKOLAH ISLAM TERPADU, UMKM FOOD, …; junction ke modul & fitur registry).
export * from "./cluster";
// Kosakata agama (ddl/72-core-agama.sql — master lintas modul pemilik CORE;
// konsumen biodata calon siswa PPDB & siswa AKD).
export * from "./agama";
export * from "./tenants";
// Referensi wilayah Indonesia (ddl/42-core-wilayah.sql — master lintas modul
// pemilik CORE; konsumen ECOM alamat member & SHP payload ongkir).
export * from "./wilayah";
// Helper alokasi biaya landed lintas modul (ddl/90 refactor 2026-11-25 —
// dinaikkan dari inv/tipe.ts; konsumen inv & purchasing via barrel).
export * from "./alokasi";
