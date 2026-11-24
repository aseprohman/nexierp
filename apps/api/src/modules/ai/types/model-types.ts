/**
 * Tipe & override fitur MODEL (+HARGA) modul AI (aturan bentuk 9). Murni
 * tanpa Nest/Drizzle — hanya zod; SEMUA schema TURUNAN eksplisit schema
 * dasar `@nexierp/schemas` (`.pick()` — guard G8; dilarang mirror hand-made).
 *
 * Kontrak:
 *  - DELETE /ai/model/:id → body {version} saja (STD-07; blokir AI-014 bila
 *    sudah dipakai ai_pemakaian — riwayat biaya harus hidup);
 *  - GET /ai/model/harga?idAiModel=… → daftar harga satu model (wajib param);
 *  - GET /ai/model → filter `idAiProvider` & `status`.
 */
import { z } from "zod";

import { modelAiUpdateSchema, STATUS_AKTIF_AI } from "@nexierp/schemas";

/** Body DELETE /ai/model/:id — hapus lunak ber-version (STD-07). */
export const modelAiHapusSchema = modelAiUpdateSchema.pick({ version: true });
export type ModelAiHapus = z.infer<typeof modelAiHapusSchema>;

/** Param id numerik dari query string (`?idAiProvider=1`) — coerce aman. */
const idQuery = z.coerce.number().int().min(1, "Id wajib bilangan bulat >= 1.");

/** Filter GET /ai/model — nilai di luar bentuk → AI-002. */
export const modelAiFilterSchema = z.object({
  idAiProvider: idQuery.optional(),
  status: z.enum(STATUS_AKTIF_AI).optional(),
});
export type ModelAiFilter = z.infer<typeof modelAiFilterSchema>;

/** Query GET /ai/model/harga — idAiModel WAJIB (tanpa → AI-002). */
export const hargaAiQuerySchema = z.object({ idAiModel: idQuery });
export type HargaAiQuery = z.infer<typeof hargaAiQuerySchema>;
