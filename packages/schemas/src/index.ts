// @nexierp/schemas — zod schemas + tipe domain yang di-share web <-> api.
//
// Struktur: src/<modul>/** = satu sumber kebenaran kontrak FE & BE per modul.
// Portofolio ini menyertakan 4 modul: core (kunci DB "system"), inv, ecom, ai.
//
// Catatan: modul INVENTORY hidup di src/inv (kontrak satu sumber FE & BE).
export * from "./core";
export * from "./inv";
// CATATAN ECOM: semua kosakata berakhiran `_ECOM` / `Ecom` dan schema/view
// berprefix `ecom` — aman tanpa pin eksplisit di root barrel. moneySchema
// (inv) DIPINJAM tanpa re-ekspor (G11).
export * from "./ecom";
// CATATAN AI: semua kosakata berakhiran `_AI` / `Ai` dan schema/view berprefix
// `ai` — aman tanpa pin eksplisit di root barrel (provider, model, harga
// historis, pemakaian).
export * from "./ai";
