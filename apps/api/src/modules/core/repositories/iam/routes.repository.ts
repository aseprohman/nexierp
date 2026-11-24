/**
 * RoutesRepository — SATU-SATUNYA pengguna schema Drizzle fitur IAM ROUTES
 * (registry `core_routes` — inventory SEMUA endpoint API, business key
 * method+uri_pattern, permission_code "{modul}.{fitur}.{method}") + mapper
 * BARIS → VIEW `routeToView` (kontrak VIEW = `@nexierp/schemas`
 * core/routes.ts — routeViewSchema).
 *
 * Semua method menerima executor `Db | Tx` — pemanggil (service) meneruskan
 * `this.db` untuk baca non-transaksi (registry dibaca via RouteRegistryService
 * cache in-memory; tabel ini hanya dibaca di sini). Invalidasi registry
 * setelah mutasi adalah urusan service — bukan repo.
 *
 * Sumber query: iam/routes.service.ts (VERBATIM — tabel, operator drizzle,
 * where, order persis sumber).
 */
import { Inject, Injectable } from "@nestjs/common";
import {
  and,
  asc,
  count,
  eq,
  ilike,
  like,
  or,
  type SQL,
} from "drizzle-orm";

import {
  buildPage,
  drizzlePageBounds,
  PageRequest,
  type Page,
} from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import {
  coreRoutes,
  type coreHttpMethod,
} from "@/core/database/schema/core";
import type { Db, Tx } from "@/core/database/unit-of-work";
import type { RouteView } from "@nexierp/schemas";

import { iso, isoRequired } from "@/modules/core/shared/views";

/** Baris mentah core_routes (dipakai service via type import). */
export type CoreRouteRow = typeof coreRoutes.$inferSelect;

/** Nilai enum pg core_http_method. */
export type HttpMethod = (typeof coreHttpMethod.enumValues)[number];

/**
 * routeToView — baris core_routes (routeViewSchema). Disalin verbatim
 * dari rbac/rbac.views.ts.
 */
export function routeToView(r: CoreRouteRow) {
  return {
    id: r.id,
    method: r.method,
    uriPattern: r.uriPattern,
    permissionCode: r.permissionCode,
    createdAt: isoRequired(r.createdAt),
    updatedAt: iso(r.updatedAt),
  };
}

@Injectable()
export class RoutesRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /* ================================================================ */
  /* Baca — list, detail, peta permission                             */
  /* ================================================================ */

  /** Peta "METHOD /uri" → permission code — seluruh core_routes (tanpa paging). */
  async listAllForMap(
    exec: Db | Tx,
  ): Promise<{ method: HttpMethod; uri: string; code: string }[]> {
    return exec
      .select({
        method: coreRoutes.method,
        uri: coreRoutes.uriPattern,
        code: coreRoutes.permissionCode,
      })
      .from(coreRoutes);
  }

  /**
   * Daftar route — paginated + filter `method` (exact) dan `module`
   * (segmen pertama permission_code: `module` → `LIKE 'module.%'`).
   */
  async list(exec: Db | Tx, query: unknown): Promise<Page<RouteView>> {
    const req = PageRequest.fromQuery(query);
    const conds: (SQL | undefined)[] = [];
    const search = req.filters["search"];
    const method = req.filters["method"];
    if (method)
      conds.push(eq(coreRoutes.method, method.toLowerCase() as HttpMethod));
    const moduleKey = req.filters["module"];
    if (moduleKey)
      conds.push(like(coreRoutes.permissionCode, `${moduleKey}.%`));
    if (search)
      conds.push(
        or(
          ilike(coreRoutes.uriPattern, `%${search}%`),
          ilike(coreRoutes.permissionCode, `%${search}%`),
        ),
      );
    const where = conds.length > 0 ? and(...conds) : undefined;

    const bounds = drizzlePageBounds(req, {
      id: coreRoutes.id,
      method: coreRoutes.method,
      uri_pattern: coreRoutes.uriPattern,
      permission_code: coreRoutes.permissionCode,
      created_at: coreRoutes.createdAt,
      updated_at: coreRoutes.updatedAt,
    });

    const [rows, totals] = await Promise.all([
      exec
        .select()
        .from(coreRoutes)
        .where(where)
        .orderBy(
          ...(bounds.orderBy.length > 0
            ? bounds.orderBy
            : [asc(coreRoutes.uriPattern), asc(coreRoutes.id)]),
        )
        .limit(bounds.limit)
        .offset(bounds.offset),
      exec.select({ total: count() }).from(coreRoutes).where(where),
    ]);
    return buildPage(rows.map(routeToView), Number(totals[0]?.total ?? 0), req);
  }

  /** Route by id (baris PENUH) — null bila tidak ada (service → 404). */
  async findById(exec: Db | Tx, id: number): Promise<CoreRouteRow | null> {
    const [row] = await exec
      .select()
      .from(coreRoutes)
      .where(eq(coreRoutes.id, id))
      .limit(1);
    return row ?? null;
  }
}
