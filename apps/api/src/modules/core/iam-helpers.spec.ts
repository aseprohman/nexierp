/**
 * Test helper murni IAM — `apakahParentKeturunan` (guard anti-siklus parent
 * menu, PATCH /system/menus/:id). Regresi untuk perbaikan P0: sebelumnya
 * API menerima parent = keturunan sendiri → siklus A→B→A membuat subtree
 * hilang dari tree navigasi.
 */
import { apakahParentKeturunan } from "@/modules/core/domain/menu-rules";

describe("IAM — apakahParentKeturunan (guard anti-siklus parent menu)", () => {
  /** Rantai: 529 → 528 (root); 613 → 529; 700 → 613. */
  const parentOf = (id: number): number | null =>
    ({ 529: 528, 613: 529, 700: 613 })[id as keyof Record<number, number>] ??
    null;

  it("true — parent adalah anak langsung (siklus 2 node)", () => {
    // PATCH menu 529 dengan parent 613 (anaknya) → siklus.
    expect(apakahParentKeturunan(parentOf, 529, 613)).toBe(true);
  });

  it("true — parent adalah cucu (siklus dalam)", () => {
    // PATCH menu 529 dengan parent 700 (cucunya) → siklus.
    expect(apakahParentKeturunan(parentOf, 529, 700)).toBe(true);
  });

  it("false — parent unrelated di rantai lain", () => {
    // PATCH menu 613 dengan parent 528 (root lain) → sah.
    expect(apakahParentKeturunan(parentOf, 613, 528)).toBe(false);
  });

  it("false — parent root tanpa rantai ke target", () => {
    // PATCH menu 528 dengan parent 613 → 613 tak punya rantai ke 528? punya:
    // 613→529→528 mencapai target → TRUE (siklus). Pakai parent 700 untuk false.
    expect(apakahParentKeturunan(parentOf, 528, 700)).toBe(true);
    // related beda arah: target 700, parent 528 (root) → 528 tak bertaut 700.
    expect(apakahParentKeturunan(parentOf, 700, 528)).toBe(false);
  });

  it("false + terminasi — rantai data korup bersiklus tanpa menyentuh target", () => {
    // Siklus korup A(80)↔B(81) yang tidak memuat target 1 — harus berhenti
    // (guard dikunjungi), bukan infinite loop.
    const korup = (id: number): number | null =>
      ({ 80: 81, 81: 80 })[id as keyof Record<number, number>] ?? null;
    expect(apakahParentKeturunan(korup, 1, 80)).toBe(false);
  });

  it("true — target berada di dalam siklus korup", () => {
    const korup = (id: number): number | null =>
      ({ 80: 81, 81: 80 })[id as keyof Record<number, number>] ?? null;
    expect(apakahParentKeturunan(korup, 81, 80)).toBe(true);
  });
});
