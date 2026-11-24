"use client";

/**
 * Jalur kompatibilitas lama — implementasi pindah ke `lib/ui-guard` (library
 * guard reusable). Import dari sini tetap berfungsi untuk 150+ pemakai:
 * `usePermission`, `GuardedButton` (perilaku identik: nonaktif + tooltip).
 *
 * Refactor halaman baru sebaiknya import langsung dari `@/lib/ui-guard`.
 */
export { GuardedButton, usePermission } from "@/lib/ui-guard";
