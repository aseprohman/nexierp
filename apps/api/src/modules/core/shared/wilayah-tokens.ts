/**
 * Token facade WILAYAH — SATU jalur baca master wilayah CORE oleh modul
 * lain (pola token disanksi: SLS_SO_KANAL_POS/PGW_INTENT_SERVICE). Modul
 * konsumen (mis. ECOM endpoint portal publik) TIDAK PERNAH menyentuh
 * schema/repo wilayah langsung — baca-saja via service ini.
 */
export const CORE_WILAYAH_SERVICE = Symbol("CORE_WILAYAH_SERVICE");
