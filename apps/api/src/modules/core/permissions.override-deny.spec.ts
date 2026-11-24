/**
 * Spec override per-user v3 — IamUserOverridesService.create/remove
 * (core_user_permissions PER SET PERMISSION: pasangan unik user+permission
 * untuk baris hidup, granted, expires_at, soft delete — ddl/52) + efek ke
 * PermissionCompilerService (SET dipancar ke code route via junction
 * core_permissions_routes — grant add dulu, deny remove terakhir: deny
 * menang, expiry dihormati).
 *
 * Route TIDAK dibuat lewat API (CRUD core_routes dihapus — registry diisi
 * `scanroutes.sh`): spec memakai route FIXTURE hasil seed (`get
 * /system/routes/:id`) dan menghubungkannya ke SET temporer lewat
 * IamPermissionsService.assignRoutes. Yang dibuat/dibersihkan spec hanya
 * role, SET, junction SET↔route, override, dan user (prefix
 * f1spec…/f1_spec_…).
 * Jalankan: DATABASE_URL=...nexierp_test pnpm --filter api test -- permissions.override-deny
 */
import { and, eq, isNull } from "drizzle-orm";

import {
  corePermissionsRoutes,
  coreRoutes,
  coreUserPermissions,
  coreUsersRoles,
} from "@/core/database/schema/core";

import {
  cleanupTestPermission,
  cleanupTestRole,
  cleanupTestUser,
  closeRbacTestContext,
  coreAuditTrail,
  createRbacTestContext,
  type RbacTestContext,
} from "@/modules/core/testing/rbac.spec-helper";

const RUN = Date.now();
const USERNAME = `f1_spec_deny_${RUN}`;
const USERNAME_NO_ROLE = `f1_spec_deny_norole_${RUN}`;
const ROLE_CODE = `f1spec_role_${RUN}`;
const SET_NAME = `f1spec${RUN}.override`;
/** Fixture route hasil seed scanroutes (jangan dibuat/dihapus). */
const ROUTE = { method: "get", uriPattern: "/system/routes/:id" } as const;

describe("IamUserOverridesService — deny & expiry override per-user PER SET PERMISSION (v3)", () => {
  let ctx: RbacTestContext;
  let roleId = 0;
  let setId = 0;
  let routeId = 0;
  let code = ""; // permission code route fixture — satu sumber = core_routes
  let userId = 0; // user PEMEGANG role (basis pembanding deny/expiry)
  let userIdNoRole = 0; // user TANPA role (grant override tunggal)
  let overrideIdA = 0; // baris override user pemegang role (upsert antar-test)
  let overrideIdB = 0; // baris override user tanpa role

  beforeAll(async () => {
    ctx = await createRbacTestContext();
    // Fixture route WAJIB sudah di-seed `scanroutes.sh`.
    const [route] = await ctx.db
      .select()
      .from(coreRoutes)
      .where(
        and(
          eq(coreRoutes.method, ROUTE.method),
          eq(coreRoutes.uriPattern, ROUTE.uriPattern),
        ),
      )
      .limit(1);
    if (!route) {
      throw new Error(
        "Fixture core_routes belum di-seed — jalankan scanroutes.sh pada DB test.",
      );
    }
    routeId = route.id;
    code = route.permissionCode;

    // Precondisi: role + SET temporer (memuat 1 route fixture) DI-GRANT ke
    // role + user pemegang role — deny/expiry override per SET punya basis
    // pembanding; user kedua TANPA role untuk uji grant override tunggal.
    const role = await ctx.roles.create(
      { code: ROLE_CODE, role: "Spec Deny Role" },
      ctx.ctx,
    );
    roleId = role.id;
    const set = await ctx.iam.permissions.create(
      { name: SET_NAME, moduleKey: "system" },
      ctx.ctx,
    );
    setId = set.id;
    await ctx.iam.permissions.assignRoutes(
      String(setId),
      { routeIds: [routeId] },
      ctx.ctx,
    );
    await ctx.roles.replacePermissions(
      String(roleId),
      { permissionIds: [setId] },
      ctx.ctx,
    );
    const user = await ctx.users.create(
      {
        username: USERNAME,
        fullName: "Spec Deny",
        department: "QA",
        roleIds: [roleId],
      },
      ctx.ctx,
    );
    userId = user.id;
    const userNoRole = await ctx.users.create(
      {
        username: USERNAME_NO_ROLE,
        fullName: "Spec Deny No Role",
        department: "QA",
        roleIds: [roleId], // service wajib roleIds — junction dihapus di bawah
      },
      ctx.ctx,
    );
    userIdNoRole = userNoRole.id;
    // User TANPA role: junction-nya dilepas langsung (users.create menolak
    // roleIds kosong) — grant override tunggal jadi satu-satu sumber izin.
    await ctx.db
      .delete(coreUsersRoles)
      .where(eq(coreUsersRoles.idCoreUsers, userIdNoRole));
    ctx.compiler.invalidateUser(userId);
    ctx.compiler.invalidateUser(userIdNoRole);
  });

  it("grant role SET X → code route dalam SET ada di set user (compiler.has true)", async () => {
    const before = await ctx.compiler.getUserPermissionSet(userId);
    expect(before).toContain(code); // dari grant SET ke role (union role)
    expect(await ctx.compiler.has(userId, code)).toBe(true);
  });

  it("deny override per-permission (permissionId SET X) → code DIHAPUS dari set user (deny menang atas grant role)", async () => {
    const view = await ctx.iam.overrides.create(
      { userId, permissionId: setId, granted: false, expiresAt: null },
      ctx.ctx,
    );
    overrideIdA = view.id;
    expect(overrideIdA).toBeGreaterThan(0);
    expect(view.permissionId).toBe(setId); // view v3 — target = SET permission
    expect(view.granted).toBe(false);

    ctx.compiler.invalidateUser(userId);
    expect(await ctx.compiler.has(userId, code)).toBe(false);
    const after = await ctx.compiler.getUserPermissionSet(userId);
    expect(after).not.toContain(code); // deny menang atas grant role (aturan §D2)
  });

  it("override ber-expiry lewat diabaikan → grant role kembali berlaku", async () => {
    const past = new Date(Date.now() - 3_600_000).toISOString();
    const { id } = await ctx.iam.overrides.create(
      { userId, permissionId: setId, granted: false, expiresAt: past },
      ctx.ctx,
    );
    expect(id).toBe(overrideIdA); // upsert pasangan hidup (user, permission) sama

    const rows = await ctx.db
      .select()
      .from(coreUserPermissions)
      .where(eq(coreUserPermissions.idCoreUsers, userId));
    expect(rows).toHaveLength(1); // unique partial — tanpa baris baru
    expect(rows[0]!.expiresAt).not.toBeNull();

    ctx.compiler.invalidateUser(userId);
    const set = await ctx.compiler.getUserPermissionSet(userId);
    expect(set).toContain(code); // deny kedaluwarsa → grant role tampak lagi
  });

  it("baris override bertanda pemberi (granted_by) dari JWT", async () => {
    // Upsert kembali DENY permanen (tanpa expiry) untuk pemeriksaan baris.
    await ctx.iam.overrides.create(
      { userId, permissionId: setId, granted: false },
      ctx.ctx,
    );
    const [row] = await ctx.db
      .select()
      .from(coreUserPermissions)
      .where(
        and(
          eq(coreUserPermissions.idCoreUsers, userId),
          eq(coreUserPermissions.idCorePermissions, setId),
          isNull(coreUserPermissions.deletedAt),
        ),
      );
    expect(row).toBeDefined();
    expect(row!.id).toBe(overrideIdA); // masih baris yang sama (upsert)
    expect(row!.idCoreUsersGrantedBy).toBe(ctx.ctx.actor.id); // aktor dari JWT
    expect(row!.expiresAt).toBeNull(); // permanen

    ctx.compiler.invalidateUser(userId);
    expect(await ctx.compiler.has(userId, code)).toBe(false); // deny aktif lagi
  });

  it("remove by id → SOFT DELETE, override lepas, grant role kembali; audit delete tertulis", async () => {
    const del = await ctx.iam.overrides.remove(overrideIdA, ctx.ctx);
    expect(del.ok).toBe(true);

    // Baris TIDAK dihapus fisik — tertanda deleted_at (soft delete, ddl/52).
    const [row] = await ctx.db
      .select()
      .from(coreUserPermissions)
      .where(eq(coreUserPermissions.id, overrideIdA));
    expect(row).toBeDefined();
    expect(row!.deletedAt).not.toBeNull();

    ctx.compiler.invalidateUser(userId);
    expect(await ctx.compiler.getUserPermissionSet(userId)).toContain(code);

    const audits = await ctx.db
      .select()
      .from(coreAuditTrail)
      .where(eq(coreAuditTrail.entityType, "user_permission"));
    expect(
      audits.some(
        (a) =>
          a.action === "delete" &&
          a.entityId === `${userId}/permission#${setId}` &&
          a.actorName === ctx.ctx.actor.username,
      ),
    ).toBe(true);
  });

  it("grant override (permissionId) untuk user TANPA role → code route tetap di set user", async () => {
    const view = await ctx.iam.overrides.create(
      { userId: userIdNoRole, permissionId: setId, granted: true },
      ctx.ctx,
    );
    overrideIdB = view.id;
    expect(overrideIdB).toBeGreaterThan(0);

    ctx.compiler.invalidateUser(userIdNoRole);
    expect(await ctx.compiler.has(userIdNoRole, code)).toBe(true); // tanpa role pun
  });

  it("upsert pasangan user+permission sama → baris tetap SATU (tanpa baris baru)", async () => {
    const viaUpsert = await ctx.iam.overrides.create(
      { userId: userIdNoRole, permissionId: setId, granted: false },
      ctx.ctx,
    );
    expect(viaUpsert.id).toBe(overrideIdB); // unique partial — baris SAMA

    const rows = await ctx.db
      .select()
      .from(coreUserPermissions)
      .where(eq(coreUserPermissions.idCoreUsers, userIdNoRole));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.granted).toBe(false); // grant diubah jadi deny via upsert

    ctx.compiler.invalidateUser(userIdNoRole);
    expect(await ctx.compiler.has(userIdNoRole, code)).toBe(false);
  });

  it("404 SYS-404 bila menghapus override yang tidak ada", async () => {
    await expect(
      ctx.iam.overrides.remove(999999999, ctx.ctx),
    ).rejects.toMatchObject({
      code: "SYS-404",
    });
  });

  it("404 SYS-404 bila permissionId / userId tidak dikenal", async () => {
    await expect(
      ctx.iam.overrides.create(
        { userId, permissionId: 999999999, granted: true },
        ctx.ctx,
      ),
    ).rejects.toMatchObject({ code: "SYS-404" });
    await expect(
      ctx.iam.overrides.create(
        { userId: 999999999, permissionId: setId, granted: true },
        ctx.ctx,
      ),
    ).rejects.toMatchObject({ code: "SYS-404" });
  });

  afterAll(async () => {
    await cleanupTestUser(ctx.db, USERNAME); // cascade core_user_permissions
    await cleanupTestUser(ctx.db, USERNAME_NO_ROLE);
    await cleanupTestRole(ctx.db, ROLE_CODE); // junction role×SET CASCADE
    // Lepas junction SET↔route milik SET spek — route FIXTURE TIDAK dihapus.
    await ctx.db
      .delete(corePermissionsRoutes)
      .where(eq(corePermissionsRoutes.idCorePermissions, setId));
    await cleanupTestPermission(ctx.db, SET_NAME);
    ctx.compiler.invalidateAll();
    await closeRbacTestContext(ctx);
  });
});
