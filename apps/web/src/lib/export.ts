/** Unduh data sebagai file CSV (client-side). */
export function downloadCsv(
  filename: string,
  headers: string[],
  rows: (string | number)[][],
) {
  const escape = (v: string | number) => {
    const s = String(v ?? "");
    return /[",\n;]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  const csv = [headers, ...rows].map((r) => r.map(escape).join(";")).join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  triggerDownload(filename, blob);
}

/**
 * Unduh data sebagai file Excel (.xls) — dibangun dari tabel HTML
 * sehingga bisa langsung dibuka Microsoft Excel / WPS / LibreOffice.
 */
export function downloadXls(
  filename: string,
  title: string,
  headers: string[],
  rows: (string | number)[][],
) {
  const esc = (v: string | number) =>
    String(v ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  const html = `
<html xmlns:x="urn:schemas-microsoft-com:office:excel">
<head><meta charset="utf-8" />
<style>
  td, th { border: 1px solid #cbd5e1; padding: 4px 8px; font-family: sans-serif; font-size: 12px; }
  th { background: #dbeafe; font-weight: 700; }
  .title { font-size: 14px; font-weight: 700; }
</style></head>
<body>
<table>
  <tr><td colspan="${headers.length}" class="title">${esc(title)}</td></tr>
  <tr><td colspan="${headers.length}"></td></tr>
  <tr>${headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr>
  ${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("\n")}
</table>
</body></html>`;
  triggerDownload(
    filename,
    new Blob(["\uFEFF" + html], { type: "application/vnd.ms-excel" }),
  );
}

function triggerDownload(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
