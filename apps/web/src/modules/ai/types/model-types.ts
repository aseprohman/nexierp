/**
 * Konstanta & helper murni NON-UI fitur MODEL AI — format budget bulanan
 * (DALAM UANG, bukan token) & spesifikasi jendela konteks.
 */
import { formatUangAi } from "@/modules/ai/types/pemakaian-types";

/**
 * Budget bulanan model untuk tampilan — NULL = tanpa batas; angka diformat
 * dengan mata uang baris. Keputusan pemilik 2026-11-23: budget DALAM UANG.
 */
export function formatBudgetAi(budget: number | null, mataUang: string): string {
  if (budget == null) return "Tanpa batas";
  return formatUangAi(budget, mataUang);
}

/** Ringkas spesifikasi jendela konteks / max output model (angka ribuan). */
export function formatKonteksAi(nilai: number | null): string {
  if (nilai == null) return "—";
  return new Intl.NumberFormat("id-ID").format(nilai);
}

/** setValueAs angka opsional form RHF — input kosong → null (tanpa batas). */
export function angkaOpsional(v: string | null): number | null {
  return v === "" || v == null ? null : Number(v);
}
