/**
 * Template HTML email generik — layout brand inline-style (klien email tidak
 * mendukung CSS eksternal) + pasangan teks polos. MURNI presentasi generik:
 * tanpa logika bisnis — konten (judul/paragraf/tombol) dari pemanggil.
 */

export interface KemasHtmlEmailInput {
  /** Judul di kepala kartu (mis. "Aktivasi Akun Member"). */
  judul: string;
  /** Sapaan pembuka (mis. "Halo Budi,"); absen = langsung paragraf. */
  sapaan?: string;
  /** Paragraf isi (urutan dipertahankan). */
  paragraf: string[];
  /** Tombol aksi utama (mis. link aktivasi); absen = tanpa tombol. */
  tombol?: { label: string; url: string };
  /** Paragraf penutup (mis. catatan kedaluwarsa). */
  penutup?: string[];
}

/** Bangun pasangan {html, teks} untuk satu email — html inline-style aman klien. */
export function kemasHtmlEmail(input: KemasHtmlEmailInput): {
  html: string;
  teks: string;
} {
  const baris = (p: string) =>
    `<p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:#334155">${p}</p>`;

  const html = `<!DOCTYPE html>
<html lang="id">
<body style="margin:0;padding:24px;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"
             style="max-width:520px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0">
        <tr>
          <td style="background:#0f172a;padding:20px 32px">
            <span style="font-size:18px;font-weight:800;letter-spacing:1px;color:#ffffff">NEXIERP</span>
          </td>
        </tr>
        <tr>
          <td style="padding:32px">
            <h1 style="margin:0 0 16px;font-size:20px;color:#0f172a">${input.judul}</h1>
            ${input.sapaan ? `<p style="margin:0 0 12px;font-size:14px;font-weight:700;color:#0f172a">${input.sapaan}</p>` : ""}
            ${input.paragraf.map(baris).join("\n            ")}
            ${
              input.tombol
                ? `<p style="margin:24px 0">
              <a href="${input.tombol.url}"
                 style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;
                        font-size:14px;font-weight:700;padding:12px 28px;border-radius:10px">
                ${input.tombol.label}
              </a>
            </p>
            <p style="margin:0 0 12px;font-size:12px;line-height:1.6;color:#64748b;word-break:break-all">
              Bila tombol tidak berfungsi, salin tautan berikut ke peramban:<br/>
              ${input.tombol.url}
            </p>`
                : ""
            }
            ${(input.penutup ?? []).map(baris).join("\n            ")}
          </td>
        </tr>
        <tr>
          <td style="background:#f8fafc;padding:16px 32px;border-top:1px solid #e2e8f0">
            <p style="margin:0;font-size:11px;color:#94a3b8">
              Email otomatis dari NEXIERP — jangan balas email ini.
            </p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  const teks = [
    "NEXIERP",
    "",
    input.judul,
    ...(input.sapaan ? ["", input.sapaan] : []),
    "",
    ...input.paragraf,
    ...(input.tombol ? ["", `${input.tombol.label}:`, input.tombol.url] : []),
    ...(input.penutup ?? []).length ? ["", ...(input.penutup ?? [])] : [],
  ].join("\n");

  return { html, teks };
}
