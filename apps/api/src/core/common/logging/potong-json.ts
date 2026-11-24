/**
 * Ringkas nilai jsonb untuk baris log vendor (L1 core — pemakai ≥2 modul:
 * SHP `potongJsonLog`, PGW log gagal charge/status/batal) — string dipotong
 * 500 char, objek/array dibatasi jumlah kunci/elemen (observability permanen:
 * pesan asli vendor tetap utuh tanpa membengkakkan baris log).
 *
 * Aman BR-secret: body RESPON vendor tidak memuat secret kita (kredensial
 * hanya keluar lewat header Authorization, yang tidak pernah disimpan).
 */
export function potongJsonLog(v: unknown, batas = 500, maksKunci = 12): unknown {
  if (typeof v === "string") return v.slice(0, batas);
  if (Array.isArray(v)) return v.slice(0, maksKunci).map((x) => potongJsonLog(x, batas, maksKunci));
  if (v && typeof v === "object") {
    const hasil: Record<string, unknown> = {};
    for (const [k, nilai] of Object.entries(v).slice(0, maksKunci)) {
      hasil[k] = potongJsonLog(nilai, batas, maksKunci);
    }
    return hasil;
  }
  return v;
}
