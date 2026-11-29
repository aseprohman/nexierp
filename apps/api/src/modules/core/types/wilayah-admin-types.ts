// types/wilayah-admin-types — tipe & override lokal fitur wilayah-admin modul core (dipindah verbatim dari wilayah_admin/wilayah-admin.controller.ts; file sumber dibersihkan pada gelombang konsolidasi).
import { z } from "zod";

/** Respons delete seragam `{ ok: true }` — satu deklarasi. */
export const okTrueSchema = z.object({ ok: z.literal(true) });
