/**
 * Kompiler permission efektif — RBAC v2.1 SET-based, SATU SUMBER CODE =
 * `core_routes.permission_code` (ddl/21-permission-sets.sql).
 *
 * `core_permissions` kini = SET permission bernama (TANPA kolom code);
 * junction `core_permissions_routes` memetakan SET ↔ route; override
 * per-user `core_user_permissions` granularitasnya PER SET PERMISSION
 * (`id_core_permissions`, ddl/52 — bukan per-route lagi).
 *
 * Permission efektif SATU USER:
 *   1. UNION `core_routes.permission_code` via SEMUA role user:
 *      core_users_roles → core_role_permissions (grant SET) →
 *      core_permissions_routes (junction) → core_routes,
 *      hanya SET status 'active' dan modulnya enabled
 *      (modul disabled = route nonaktif — semantik sama dengan sebelumnya);
 *   2. override per-user PER SET `core_user_permissions`
 *      (baris hidup — deleted_at IS NULL; expires_at kosong / belum lewat):
 *      - granted=true  → menambah semua code route SET terkait;
 *      - granted=false (deny) → menghapus semua code route SET terkait;
 *      deny diterapkan SETELAH grant (deny menang atas grant).
 *
 * TIDAK ada tabel cache (dihapus dari konsep v2) — hasil di-cache in-memory
 * per user TTL 60 detik dengan invalidasi eksplisit
 * (`invalidateUser`/`invalidateAll`). Output tetap `string[]` code v2 dari
 * core_routes → bentuk `/auth/me`, PermissionsGuard, dan `lib/ui-guard`
 * frontend TIDAK berubah.
 */
import { Injectable } from "@nestjs/common";

import { PermissionCompilerRepository } from "@/core/rbac/repositories/permission-compiler.repository";

/** Entri cache permission efektif per user. */
interface UserCacheEntry {
  set: string[];
  cachedAt: number;
}

/** TTL cache in-memory permission per user — invalid via invalidateUser/All. */
export const USER_PERMISSION_CACHE_TTL_MS = 60_000;

/**
 * Listener invalidasi cache — terpasang oleh jembatan realtime
 * (RealtimeModule) untuk menerjemahkan invalidasi menjadi event socket
 * `rbac.changed`. Sengaja callback (bukan inject service) agar compiler
 * tidak membuat siklus modul AuthModule → RbacModule → RealtimeModule.
 */
export type PermissionInvalidationListener = (userIds: number[]) => void;

@Injectable()
export class PermissionCompilerService {
  /** Cache permission efektif per user — invalid via invalidateUser/All. */
  private readonly userCache = new Map<number, UserCacheEntry>();
  private readonly invalidationListeners: PermissionInvalidationListener[] = [];

  constructor(
    private readonly permissionCompilerRepo: PermissionCompilerRepository,
  ) {}

  /**
   * Pasang listener invalidasi cache — dipanggil RealtimeModule saat init;
   * menerima daftar user yang cache permission-nya baru dibuang.
   */
  onInvalidate(listener: PermissionInvalidationListener): void {
    this.invalidationListeners.push(listener);
  }

  /* -------------------------------------------------------------- */
  /* Konsumsi: guard (has), auth (getUserPermissionSet)              */
  /* -------------------------------------------------------------- */

  /**
   * Permission efektif SATU USER (multi-role union + override per-user),
   * cache in-memory TTL 60 detik. Hasil di-sort leksikografis.
   */
  async getUserPermissionSet(userId: number): Promise<string[]> {
    const hit = this.userCache.get(userId);
    if (hit && Date.now() - hit.cachedAt < USER_PERMISSION_CACHE_TTL_MS) {
      return hit.set;
    }
    const set = await this.computeUserPermissionSet(userId);
    this.userCache.set(userId, { set, cachedAt: Date.now() });
    return set;
  }

  /** Cek satu permission code untuk user — dipakai PermissionsGuard. */
  async has(userId: number, code: string): Promise<boolean> {
    const set = await this.getUserPermissionSet(userId);
    return set.includes(code);
  }

  /**
   * Buang cache satu user — dipanggil modul system setelah mutasi override.
   * Listener realtime (terpasang RealtimeModule) menerjemahkannya menjadi
   * event `rbac.changed` → klien memuat ulang `/auth/me`.
   */
  invalidateUser(userId: number): void {
    this.userCache.delete(userId);
    this.notifyInvalidation([userId]);
  }

  /**
   * Buang SEMUA cache — setelah mutasi role/permission/modul/route.
   * Hanya user yang permission-nya sempat ter-cache yang diberi tahu
   * (hanya mereka yang berpotensi menyajikan data basi).
   */
  invalidateAll(): void {
    const userIds = [...this.userCache.keys()];
    this.userCache.clear();
    this.notifyInvalidation(userIds);
  }

  /** Panggil semua listener invalidasi (aman tanpa listener). */
  private notifyInvalidation(userIds: number[]): void {
    if (userIds.length === 0) return;
    for (const listener of this.invalidationListeners) {
      listener(userIds);
    }
  }

  /* -------------------------------------------------------------- */
  /* Internal                                                        */
  /* -------------------------------------------------------------- */

  /** Union multi-role + override per-user — tanpa cache (pemanggil internal). */
  private async computeUserPermissionSet(userId: number): Promise<string[]> {
    // 1) UNION code route via SEMUA SET yang di-grant ke role user —
    //    hanya SET 'active' dan modulnya enabled (SET tanpa modul tetap
    //    dihitung). Modul disabled = seluruh route SET-nya nonaktif.
    const rolePerms = await this.permissionCompilerRepo.loadRoleRouteCodes(userId);

    const merged = new Set<string>(rolePerms.map((r) => r.code));

    // 2) Override per-user PER SET PERMISSION — dipancar ke code route via
    //    junction core_permissions_routes; hanya baris hidup (soft-delete)
    //    yang belum kedaluwarsa.
    const overrides = await this.permissionCompilerRepo.loadUserRouteOverrides(userId);

    // Grant dulu, deny terakhir — deny menang atas grant (aturan §D2).
    for (const o of overrides) {
      if (o.granted) merged.add(o.code);
    }
    for (const o of overrides) {
      if (!o.granted) merged.delete(o.code);
    }

    return [...merged].sort();
  }
}
