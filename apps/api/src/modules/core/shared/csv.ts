// shared/csv — generator CSV tanpa dependency, escape RFC 4180 (dipindah verbatim dari security/csv.ts; file sumber dihapus pada gelombang konsolidasi).
/**
 * Generator CSV sederhana TANPA dependency (deviasi dari mockup yang
 * mengekspor XLSX client-side) — dipakai GET /v1/system/audit-trail/export.
 *
 * Aturan escape RFC 4180: sel yang memuat koma, tanda kutip, titik-koma,
 * atau newline dibungkus kutip-ganda; kutip di dalam sel digandakan.
 * Baris dipisah CRLF agar aman dibuka Excel.
 */

/** Sel apa pun → string CSV yang sudah aman. */
export function csvCell(value: unknown): string {
  if (value == null) return "";
  const s = typeof value === "object" ? JSON.stringify(value) : String(value);
  return /[";\n\r,]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Susun dokumen CSV dari header + baris (nilai sel bebas). */
export function toCsv(
  headers: readonly string[],
  rows: readonly unknown[][],
): string {
  const lines = [
    headers.map(csvCell).join(","),
    ...rows.map((row) => row.map(csvCell).join(",")),
  ];
  return `${lines.join("\r\n")}\r\n`;
}

/** Nama file attachment yang aman untuk header Content-Disposition. */
export function csvAttachmentFilename(prefix: string, now: Date): string {
  const stamp = now.toISOString().slice(0, 19).replace(/[:T]/g, "-");
  return `attachment; filename="${prefix}-${stamp}.csv"`;
}
