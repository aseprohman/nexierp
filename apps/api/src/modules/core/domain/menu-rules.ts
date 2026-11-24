// domain/menu-rules — aturan murni anti-siklus parent menu (dipindah verbatim dari iam/iam-helpers.ts).

/**
 * Apakah `parentUsulan` adalah keturunan dari `target`? — guard anti-siklus
 * parent menu (PATCH /system/menus/:id): bila true, menjadikan
 * `parentUsulan` sebagai parent `target` membentuk siklus A→B→…→A yang
 * membuat subtree hilang dari tree navigasi.
 *
 * `parentOf` = accessor rantai parent (id → parent id | null) — DB/live data;
 * guard `dikunjungi` melindungi dari siklus data lama yang sudah korup
 * (terminasi, bukan infinite loop).
 */
export function apakahParentKeturunan(
  parentOf: (id: number) => number | null,
  target: number,
  parentUsulan: number,
): boolean {
  let cursor: number | null = parentUsulan;
  const dikunjungi = new Set<number>();
  while (cursor != null && !dikunjungi.has(cursor)) {
    dikunjungi.add(cursor);
    if (cursor === target) return true;
    cursor = parentOf(cursor);
  }
  return false;
}
