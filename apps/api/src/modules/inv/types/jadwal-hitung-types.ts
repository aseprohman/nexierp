// types/jadwal-hitung-types — skema & tipe lokal fitur jadwal-hitung modul inv (disalin VERBATIM dari operasi/jadwal-hitung.controller.ts const level modul; file sumber dibersihkan pada gelombang konsolidasi).
import { z } from "zod";

/** Body kosong utk POST generate (aksi tanpa payload). */
const generateBodySchema = z.object({}).strict().optional();

/** Tipe turunan body generate (z.infer — objek kosong | undefined). */
export type JadwalHitungGenerateBody = z.infer<typeof generateBodySchema>;

export { generateBodySchema };
