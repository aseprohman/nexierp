// types/datascope-types — tipe & override lokal fitur datascope modul core (dipindah verbatim dari iam/datascope.controller.ts; file sumber dibersihkan pada gelombang konsolidasi).
import { z } from "zod";

import { scopeDefinitionViewSchema } from "@nexierp/schemas";

/** View definisi + ringkasan jumlah assignment (field tambahan di luar view). */
const scopeDefinitionSummarySchema = scopeDefinitionViewSchema.extend({
  assignmentCount: z.number().int().min(0),
});

/** Tipe turunan schema ringkasan definisi scope (z.infer satu sumber). */
export type ScopeDefinitionSummary = z.infer<typeof scopeDefinitionSummarySchema>;

export { scopeDefinitionSummarySchema };

/* ------------------------------------------------------------------ */
/* Konstanta fitur datascope (aturan bentuk 9 — pindahan repository)   */
/* ------------------------------------------------------------------ */

/** Label Indonesia kolom FK umum — sisanya humanize generik. */
export const SCOPE_FK_LABELS: Record<string, string> = {
  id_inventory_items: "Barang",
  id_inventory_warehouses: "Gudang/Storage",
  id_inventory_categories: "Kategori",
  id_inventory_batches: "Lot",
  id_inventory_serials: "Serial",
  id_inventory_uoms: "Satuan",
  id_purchasing_suppliers: "Supplier",
  item: "Barang",
  warehouse: "Gudang/Storage",
  category: "Kategori",
};
