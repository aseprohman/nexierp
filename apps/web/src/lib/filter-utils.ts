/**
 * Util filter & opsi kosakata bersama FE (L1) — dipakai banyak modul web
 * (shipment dkk. untuk filterAwalDariUrl; opsiKosakata) — hasil audit
 * reusable-coder (E7/E8). Murni, TANPA React.
 */

/**
 * Nilai filter awal dari `window.location.search` — `?filter[status]=…`.
 * Dibaca SEKALI di initializer `useState` saat mount; nilai di luar kosakata
 * sah diabaikan (kembali ke "all").
 */
export function filterAwalDariUrl(key: string, sah: readonly string[]): string {
  if (typeof window === "undefined") return "all";
  const v = new URLSearchParams(window.location.search).get(`filter[${key}]`);
  return v != null && sah.includes(v) ? v : "all";
}

/** Opsi Select dari kosakata konstanta paket + labelnya. */
export function opsiKosakata<K extends string>(
  vocab: readonly K[],
  label: Record<K, string>,
): { v: K; label: string }[] {
  return vocab.map((v) => ({ v, label: label[v] }));
}
