/**
 * Spec REPLACE SET permission role — SystemRolesService.replacePermissions
 * (PUT /system/roles/:id/permissions, model RBAC v2.1 SET-based ddl/21) +
 * efek ke compiler. Grant role = id SET (core_permissions); permission code
 * yang dihasilkan = DISTINCT core_routes.permission_code via junction
 * core_permissions_routes.
 *
 * Route TIDAK dibuat lewat API (CRUD core_routes dihapus — registry diisi
 * `scanroutes.sh`): spec memakai route FIXTURE hasil seed (`get
 * /system/routes/:id`, `put /system/roles/:id/permissions`) dan menghubungkannya
 * ke SET temporer lewat IamPermissionsService.assignRoutes
 * (PUT /system/permissions/:id/routes). Yang dibuat/dibersihkan spec hanya
 * role, SET, junction SET↔route, dan user (prefix f1spec…/f1_spec_…).
 * Jalankan: DATABASE_URL=...nexierp_test pnpm --filter api test -- rbac
 */
import { and, eq, inArray } from "drizzle-orm";

import {
  coreAuditTrail,
  corePermissionsRoutes,
  coreRolePermissions,
  coreRoutes,
} from "@/core/database/schema/core";

import {
  cleanupTestPermission,
  cleanupTestRole,
  cleanupTestUser,
  closeRbacTestContext,
  createRbacTestContext,
  type RbacTestContext,
} from "@/modules/core/testing/rbac.spec-helper";

const RUN = Date.now();
const ROLE_CODE = `f1spec_role_${RUN}`;
const USERNAME = `f1_spec_roles_${RUN}`;
const SET_A = `f1spec${RUN}.alpha`;
const SET_B = `f1spec${RUN}.beta`;
/** Fixture route hasil seed scanroutes (jangan dibuat/dihapus). */
const ROUTE_A = { method: "get", uriPattern: "/system/routes/:id" } as const;
const ROUTE_B = {
  method: "put",
  uriPattern: "/system/roles/:id/permissions",
} as const;

describe("SystemRolesService.replacePermissions (PUT /:id/permissions REPLACE by SET)", () => {
  let ctx: RbacTestContext;
  let roleId = 0;
  let setAId = 0;
  let setBId = 0;
  let routeAId = 0;
  let routeBId = 0;
  let codeA = "";
  let codeB = "";
  let userId = 0;

  beforeAll(async () => {
    ctx = await createRbacTestContext();
    // Fixture route WAJIB sudah di-seed `scanroutes.sh`.
    const [routeA] = await ctx.db
      .select()
      .from(coreRoutes)
      .where(
        and(
          eq(coreRoutes.method, ROUTE_A.method),
          eq(coreRoutes.uriPattern, ROUTE_A.uriPattern),
        ),
      )
      .limit(1);
    const [routeB] = await ctx.db
      .select()
      .from(coreRoutes)
      .where(
        and(
          eq(coreRoutes.method, ROUTE_B.method),
          eq(coreRoutes.uriPattern, ROUTE_B.uriPattern),
        ),
      )
      .limit(1);
    if (!routeA || !routeB) {
      throw new Error(
        "Fixture core_routes belum di-seed — jalankan scanroutes.sh pada DB test.",
      );
    }
    routeAId = routeA.id;
    routeBId = routeB.id;
    codeA = routeA.permissionCode;
    codeB = routeB.permissionCode;

    // Precondisi: role + 2 SET temporer, masing-masing memuat 1 route fixture
    // (junction diisi via service SET — bukan CRUD route) + user pemegang role.
    const role = await ctx.roles.create(
      { code: ROLE_CODE, role: "Spec Replace Role" },
      ctx.ctx,
    );
    roleId = role.id;
    const setA = await ctx.iam.permissions.create(
      { name: SET_A, moduleKey: "system" },
      ctx.ctx,
    );
    setAId = setA.id;
    const setB = await ctx.iam.permissions.create(
      { name: SET_B, moduleKey: "system" },
      ctx.ctx,
    );
    setBId = setB.id;
    await ctx.iam.permissions.assignRoutes(
      String(setAId),
      { routeIds: [routeAId] },
      ctx.ctx,
    );
    await ctx.iam.permissions.assignRoutes(
      String(setBId),
      { routeIds: [routeBId] },
      ctx.ctx,
    );
    const user = await ctx.users.create(
      {
        username: USERNAME,
        fullName: "Spec Replace",
        department: "QA",
        roleIds: [roleId],
      },
      ctx.ctx,
    );
    userId = user.id;
  });

  it("REPLACE {setA} → grant tunggal; set efektif user memuat code route (union role)", async () => {
    const res = await ctx.roles.replacePermissions(
      String(roleId),
      { permissionIds: [setAId] },
      ctx.ctx,
    );
    expect(res.granted).toEqual([codeA]);

    ctx.compiler.invalidateUser(userId);
    const set = await ctx.compiler.getUserPermissionSet(userId);
    expect(set).toContain(codeA);
    expect(set).not.toContain(codeB);

    // GET /:id/permissions → DISTINCT permission code via junction.
    const codes = await ctx.roles.getPermissions(String(roleId));
    expect(codes).toEqual([codeA]);

    // GET /:id/permission-sets → id SET dari junction core_role_permissions.
    const setIds = await ctx.roles.getPermissionSetIds(String(roleId));
    expect(setIds).toEqual([setAId]);
  });

  it("REPLACE {setB} MENGHAPUS setA (semantik replace, bukan tambah)", async () => {
    const res = await ctx.roles.replacePermissions(
      String(roleId),
      { permissionIds: [setBId, setBId] }, // duplikat input → dedupe
      ctx.ctx,
    );
    expect(res.granted).toEqual([codeB]);

    const rows = await ctx.db
      .select()
      .from(coreRolePermissions)
      .where(eq(coreRolePermissions.idCoreRoles, roleId));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.idCorePermissions).toBe(setBId); // grant role = id SET

    ctx.compiler.invalidateUser(userId);
    const set = await ctx.compiler.getUserPermissionSet(userId);
    expect(set).toContain(codeB);
    expect(set).not.toContain(codeA);
  });

  it("REPLACE [] → semua grant role lepas; set efektif user kosong dari role ini", async () => {
    const res = await ctx.roles.replacePermissions(
      String(roleId),
      { permissionIds: [] },
      ctx.ctx,
    );
    expect(res.granted).toEqual([]);
    const rows = await ctx.db
      .select()
      .from(coreRolePermissions)
      .where(eq(coreRolePermissions.idCoreRoles, roleId));
    expect(rows).toHaveLength(0);
    expect(await ctx.roles.getPermissionSetIds(String(roleId))).toEqual([]);

    ctx.compiler.invalidateUser(userId);
    const set = await ctx.compiler.getUserPermissionSet(userId);
    expect(set).not.toContain(codeB);
  });

  it("menulis audit role_permission action 'replace' dengan before/after kode", async () => {
    const audits = await ctx.db
      .select()
      .from(coreAuditTrail)
      .where(eq(coreAuditTrail.entityType, "role_permission"));
    const entry = audits.find(
      (a) =>
        a.entityId === String(roleId) &&
        a.action === "replace" &&
        a.actorName === ctx.ctx.actor.username,
    );
    expect(entry).toBeDefined();
    expect(Array.isArray(entry?.afterValue?.["permissions"])).toBe(true);
  });

  it("404 SYS-404 bila permissionIds memuat id SET tak dikenal (tidak ada baris tertulis)", async () => {
    await expect(
      ctx.roles.replacePermissions(
        String(roleId),
        { permissionIds: [setAId, 999999999] },
        ctx.ctx,
      ),
    ).rejects.toMatchObject({ code: "SYS-404" });
    const rows = await ctx.db
      .select()
      .from(coreRolePermissions)
      .where(eq(coreRolePermissions.idCoreRoles, roleId));
    expect(rows).toHaveLength(0); // REPLACE gagal → state tidak berubah
  });

  it("404 SYS-404 untuk role yang tidak ada", async () => {
    await expect(
      ctx.roles.replacePermissions(
        "999999999",
        { permissionIds: [setAId] },
        ctx.ctx,
      ),
    ).rejects.toMatchObject({ code: "SYS-404" });
  });

  afterAll(async () => {
    await cleanupTestUser(ctx.db, USERNAME);
    await cleanupTestRole(ctx.db, ROLE_CODE); // junction role×SET CASCADE
    // Lepas junction SET↔route milik SET spek — route FIXTURE TIDAK dihapus.
    await ctx.db
      .delete(corePermissionsRoutes)
      .where(
        inArray(corePermissionsRoutes.idCorePermissions, [setAId, setBId]),
      );
    await cleanupTestPermission(ctx.db, SET_A);
    await cleanupTestPermission(ctx.db, SET_B);
    ctx.compiler.invalidateAll();
    await closeRbacTestContext(ctx);
  });
});
