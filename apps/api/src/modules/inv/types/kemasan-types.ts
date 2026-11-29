// types/kemasan-types — skema & tipe lokal fitur kemasan modul inv (disalin VERBATIM dari master/kemasan.controller.ts const level modul; file sumber dibersihkan pada gelombang konsolidasi).
import { z } from "zod";

import { kemasanViewSchema, produkLookupViewSchema } from "@nexierp/schemas";

/** Hasil lookup scanner — { kemasan, produk ringkas, qtyIsi }. */
const kemasanLookupViewSchema = z.object({
  kemasan: kemasanViewSchema,
  produk: produkLookupViewSchema,
  qtyIsi: z.number().int(),
});

/** Tipe turunan hasil lookup scanner (z.infer satu sumber). */
export type KemasanLookupView = z.infer<typeof kemasanLookupViewSchema>;

export { kemasanLookupViewSchema };
