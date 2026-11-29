// types/picking-types — skema & tipe lokal fitur picking modul inv (disalin VERBATIM dari operasi/picking.controller.ts const level modul; file sumber dibersihkan pada gelombang konsolidasi).
import { z } from "zod";

/** Body kosong untuk POST langkah (aksi tanpa payload — dipakai z.object({})). */
const langkahBodySchema = z.object({}).strict().optional();

/** Tipe turunan body langkah picking (z.infer — objek kosong | undefined). */
export type PickingLangkahBody = z.infer<typeof langkahBodySchema>;

export { langkahBodySchema };
