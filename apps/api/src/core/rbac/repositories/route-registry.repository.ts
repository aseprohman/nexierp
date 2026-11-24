/**
 * Repository RouteRegistry — SATU-SATUNYA pengguna schema Drizzle fitur
 * registry route RBAC: baca seluruh `core_routes` (method, uri_pattern,
 * permission_code) untuk memori cache `RouteRegistryService`. Parsing
 * segmen, sort deterministik, dan cache in-memory tetap di service.
 */
import { Inject, Injectable } from "@nestjs/common";

import { DB } from "@/core/database/database-tokens";
import { coreRoutes } from "@/core/database/schema/core";
import type { Db, Tx } from "@/core/database/unit-of-work";

/** Baris mentah `core_routes` hasil baca repository. */
export interface RouteRegistryRow {
  method: string;
  uriPattern: string;
  permissionCode: string;
}

@Injectable()
export class RouteRegistryRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /**
   * Muat seluruh baris `core_routes` — dipakai `RouteRegistryService.doLoad`
   * (registry kosong saat gagal ditangani service — fail-closed).
   */
  async findAllRoutes(exec: Db | Tx = this.db): Promise<RouteRegistryRow[]> {
    return exec
      .select({
        method: coreRoutes.method,
        uriPattern: coreRoutes.uriPattern,
        permissionCode: coreRoutes.permissionCode,
      })
      .from(coreRoutes);
  }
}
