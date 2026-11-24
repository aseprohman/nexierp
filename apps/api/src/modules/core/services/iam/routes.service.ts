/**
 * Service IAM ROUTES — CRUD registry `core_routes` (RBAC v2 route-centric).
 *
 * `core_routes` = inventory SEMUA endpoint API (business key method+uri_pattern,
 * permission_code "{modul}.{fitur}.{method}"). Guard membaca registry via
 * `RouteRegistryService` (cache in-memory) — setiap mutasi WAJIB
 * `registry.invalidate()` setelah commit agar perubahan langsung berlaku.
 *
 * DELETE menolak route yang masih tersambung junction
 * `core_permissions_routes` (409) — junction FK CASCADE, tapi admin harus
 * sadar melepas mapping permission dulu.
 *
 * Query Drizzle didelegasikan ke RoutesRepository (satu-satunya pengguna
 * schema `core_routes`); baca non-tx via `this.db`. Invalidasi registry
 * setelah mutasi adalah urusan service — bukan repo. Peta `map` = mapping
 * in-memory hasil baca repo — tetap di sini.
 */
import { Inject, Injectable } from "@nestjs/common";

import { AuditService } from "@/core/audit";
import { DomainError } from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { RouteRegistryService } from "@/core/rbac";
import { UnitOfWork, type Db } from "@/core/database/unit-of-work";
import {
  RoutesRepository,
  routeToView,
} from "@/modules/core/repositories/iam/routes.repository";
import { parseIdParam } from "@/modules/core/shared/views";

@Injectable()
export class IamRoutesService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly registry: RouteRegistryService,
    private readonly repo: RoutesRepository,
  ) {}

  /**
   * Daftar route — paginated + filter `method` (exact) dan `module`
   * (segmen pertama permission_code: `module` → `LIKE 'module.%'`).
   */
  /** Peta "METHOD /uri" → permission code — seluruh core_routes (tanpa paging). */
  async map(): Promise<Record<string, string>> {
    const rows = await this.repo.listAllForMap(this.db);
    const map: Record<string, string> = {};
    for (const r of rows) map[`${r.method.toUpperCase()} ${r.uri}`] = r.code;
    return map;
  }

  async list(query: unknown) {
    return this.repo.list(this.db, query);
  }

  /** Detail satu route — 404 SYS-404 bila tidak ada. */
  async get(idRaw: string) {
    const id = parseIdParam(idRaw);
    const row = await this.repo.findById(this.db, id);
    if (!row)
      throw DomainError.notFound(`Route id ${id} tidak ditemukan.`, "SYS-404");
    return routeToView(row);
  }

  /**
   * Daftarkan route baru — duplikat (method, uri_pattern) → 409 SYS-409.
   * Audit `iam_route` + `registry.invalidate()` setelah commit.
   */

  /**
   * Ubah route (permission_code dan/atau uri_pattern) — perubahan uri
   * dicek duplikat (409 SYS-409). Audit + invalidate registry.
   */

  /**
   * Hapus route — 409 SYS-409 bila masih dipakai junction
   * core_permissions_routes; audit + invalidate registry.
   */

  /**
   * Paksa registry muat ulang `core_routes` (POST /system/routes/reload) —
   * dipakai integrator setelah scanroutes menambah endpoint.
   */
  async reload(): Promise<{ total: number }> {
    await this.registry.invalidate();
    return { total: this.registry.size() };
  }
}
