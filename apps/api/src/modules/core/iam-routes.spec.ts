/**
 * Spec IAM ROUTES — model READ-ONLY (RBAC v2 route-centric).
 *
 * CRUD `core_routes` TIDAK ADA lagi di IamRoutesService: registry diisi
 * `scanroutes.sh` (bash, root repo) — bukan lewat API. Spec menguji apa yang
 * ada:
 *   - GET list paginated + filter `method`/`module`,
 *   - GET map  (peta "METHOD /uri" → permission code untuk guard UI),
 *   - GET :id  (detail + 404 SYS-404 / 400 VAL-400),
 *   - POST reload (paksa registry muat ulang → { total }),
 *   - perilaku `RouteRegistryService.resolve(method, path)` atas route yang
 *     DI-SEED di DB test: literal, segmen `:param`, case method, trailing
 *     slash, dan deny-by-default untuk endpoint/method tak terdaftar.
 *
 * Jalankan: DATABASE_URL=...nexierp_test pnpm --filter api test -- iam-routes
 * Spec TIDAK membuat/menghapus route — hanya membaca fixture hasil seed.
 */
import { and, count, eq, like, notLike } from "drizzle-orm";

import { coreRoutes } from "@/core/database/schema/core";

import {
  closeRbacTestContext,
  createRbacTestContext,
  type RbacTestContext,
} from "@/modules/core/testing/rbac.spec-helper";

const RUN = Date.now();
/** Segmen pengganti `:param` — unik per run, tak mungkin bentrok literal seed. */
const TOKEN = `f1spec${RUN}`;

/** Baris core_routes untuk fixture. */
type RouteRow = typeof coreRoutes.$inferSelect;

describe("IamRoutesService — registry read-only (list/map/get/reload) + RouteRegistryService", () => {
  let ctx: RbacTestContext;
  let totalAll = 0;
  let systemTotal = 0;
  let systemPostTotal = 0;
  /** Fixture route GET literal `/system/…` (tanpa `:param`) — paling awal abjad. */
  let lit!: RouteRow;
  /** Fixture route GET `/system/routes/:id` — wakil route ber-segmen param. */
  let param!: RouteRow;

  beforeAll(async () => {
    ctx = await createRbacTestContext();

    // Fixture route WAJIB sudah di-seed `scanroutes.sh` — spec tidak membuat route.
    [lit] = await ctx.db
      .select()
      .from(coreRoutes)
      .where(
        and(
          eq(coreRoutes.method, "get"),
          like(coreRoutes.uriPattern, "/system/%"),
          notLike(coreRoutes.uriPattern, "%:%"),
        ),
      )
      .orderBy(coreRoutes.uriPattern)
      .limit(1);
    [param] = await ctx.db
      .select()
      .from(coreRoutes)
      .where(
        and(
          eq(coreRoutes.method, "get"),
          eq(coreRoutes.uriPattern, "/system/routes/:id"),
        ),
      )
      .limit(1);
    if (!lit || !param) {
      throw new Error(
        "Fixture core_routes belum di-seed — jalankan scanroutes.sh pada DB test.",
      );
    }

    totalAll = Number(
      (await ctx.db.select({ total: count() }).from(coreRoutes))[0]?.total ?? 0,
    );
    systemTotal = Number(
      (
        await ctx.db
          .select({ total: count() })
          .from(coreRoutes)
          .where(like(coreRoutes.permissionCode, "system.%"))
      )[0]?.total ?? 0,
    );
    systemPostTotal = Number(
      (
        await ctx.db
          .select({ total: count() })
          .from(coreRoutes)
          .where(
            and(
              eq(coreRoutes.method, "post"),
              like(coreRoutes.permissionCode, "system.%"),
            ),
          )
      )[0]?.total ?? 0,
    );
  });

  it("GET list paginated — meta sesuai hitung DB, data terpotong limit", async () => {
    const page = await ctx.iam.routes.list({ page: 1, limit: 10 });
    expect(page.meta).toEqual({
      page: 1,
      limit: 10,
      total: totalAll,
      totalPages: Math.ceil(totalAll / 10),
    });
    expect(page.data).toHaveLength(Math.min(10, totalAll));
    // View route = baris DB (id, method, uri_pattern, permission_code).
    expect(page.data[0]).toMatchObject({
      method: page.data[0]!.method,
      uriPattern: page.data[0]!.uriPattern,
      permissionCode: page.data[0]!.permissionCode,
    });
  });

  it("GET list filter module=system — hanya code prefix modul; total = hitungan DB", async () => {
    const page = await ctx.iam.routes.list({ module: "system", limit: 5 });
    expect(page.meta.total).toBe(systemTotal);
    expect(page.data).toHaveLength(Math.min(5, systemTotal));
    expect(page.data.every((r) => r.permissionCode.startsWith("system."))).toBe(
      true,
    );
  });

  it("GET list filter method+module — filter bergabung (AND)", async () => {
    const page = await ctx.iam.routes.list({
      method: "post",
      module: "system",
    });
    expect(page.meta.total).toBe(systemPostTotal);
    expect(page.data.every((r) => r.method === "post")).toBe(true);
    expect(page.data.every((r) => r.permissionCode.startsWith("system."))).toBe(
      true,
    );
  });

  it("GET :id → view baris DB; 404 SYS-404 id tak dikenal; 400 VAL-400 id bukan angka", async () => {
    const view = await ctx.iam.routes.get(String(lit.id));
    expect(view).toMatchObject({
      id: lit.id,
      method: "get",
      uriPattern: lit.uriPattern,
      permissionCode: lit.permissionCode,
    });
    await expect(ctx.iam.routes.get("999999999")).rejects.toMatchObject({
      code: "SYS-404",
    });
    await expect(ctx.iam.routes.get("bukan-angka")).rejects.toMatchObject({
      code: "VAL-400",
    });
  });

  it("GET map (findmap) — peta 'METHOD /uri' → code mencakup SELURUH core_routes", async () => {
    const map = await ctx.iam.routes.map();
    expect(Object.keys(map)).toHaveLength(totalAll);
    expect(map[`GET ${lit.uriPattern}`]).toBe(lit.permissionCode);
    expect(map["GET /system/routes/:id"]).toBe(param.permissionCode);
  });

  it("POST reload — registry dimuat ulang dari DB (total = registry.size)", async () => {
    const { total } = await ctx.iam.routes.reload();
    expect(total).toBe(totalAll);
    expect(ctx.registry.size()).toBe(totalAll);
  });

  it("registry resolve route ter-seed — literal, :param, case method, trailing slash", async () => {
    // Route literal dikenali; literal (0 param) menang atas pattern `:param`.
    expect(await ctx.registry.resolve("get", lit.uriPattern)).toBe(
      lit.permissionCode,
    );
    // Method case-insensitive; trailing slash diabaikan.
    expect(await ctx.registry.resolve("GET", lit.uriPattern)).toBe(
      lit.permissionCode,
    );
    expect(await ctx.registry.resolve("get", `${lit.uriPattern}/`)).toBe(
      lit.permissionCode,
    );
    // Segmen `:param` menerima segmen non-kosong apa pun → pattern :id.
    expect(await ctx.registry.resolve("get", `/system/routes/${TOKEN}`)).toBe(
      param.permissionCode,
    );
  });

  it("registry resolve deny-by-default — endpoint/method tak terdaftar → null", async () => {
    // Method lain pada path yang sama tidak terdaftar (hanya POST /system/routes/reload literal).
    expect(
      await ctx.registry.resolve("post", `/system/routes/${TOKEN}`),
    ).toBeNull();
    // Path acak pasti tidak terdaftar → guard wajib menolak.
    expect(
      await ctx.registry.resolve("get", `/f1spec/${RUN}/tidak-ada`),
    ).toBeNull();
  });

  afterAll(async () => {
    // Tanpa cleanup data — spec hanya MEMBACA registry hasil seed scanroutes.
    ctx.compiler.invalidateAll();
    await closeRbacTestContext(ctx);
  });
});
