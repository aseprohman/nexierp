// types/menus-types — tipe & override lokal fitur menus modul core (dipindah verbatim dari iam/menus.service.ts; file sumber dibersihkan pada gelombang konsolidasi).

/** Body POST/PATCH menu — semua kolom core_menus yang bisa diubah admin. */
export interface MenuInput {
  text: string;
  urlPath?: string | null;
  parent?: number | null;
  order?: number | null;
  cssClass?: string | null;
  icon?: string | null;
  externalHref?: string | null;
  /** Modul pemilik menu (FK core_modules) — null = header global. */
  idCoreModules?: number | null;
}
