/**
 * Spec createUser — SystemUsersService.create (port mock api.ts:325), MODEL v2:
 * multi-role via junction core_users_roles (tanpa kolom id_core_roles).
 * Jalankan: DATABASE_URL=...nexierp_test pnpm --filter api test -- rbac
 * Data test dibersihkan sendiri (username prefix f1_spec_, role prefix f1_spec_).
 */
import { eq, inArray } from "drizzle-orm";

import {
  coreAuditTrail,
  corePasswordHistory,
  coreUsers,
  coreUsersRoles,
} from "@/core/database/schema/core";
import { createUserSchema } from "@nexierp/schemas";
import { parseWith } from "@/core/common";

import {
  cleanupTestRole,
  cleanupTestUser,
  closeRbacTestContext,
  createRbacTestContext,
  type RbacTestContext,
} from "@/modules/core/testing/rbac.spec-helper";
import { generateTemporaryPassword } from "@/modules/core/services/rbac/users.service";

const USERNAME = `f1_spec_create_${Date.now()}`;
const ROLE_CODE = `f1_spec_create_${Date.now()}`;

describe("SystemUsersService.create (v2 multi-role)", () => {
  let ctx: RbacTestContext;
  let roleId = 0;

  beforeAll(async () => {
    ctx = await createRbacTestContext();
    // Precondisi sendiri: role temporer (createRoleSchema v2).
    const role = await ctx.roles.create(
      { code: ROLE_CODE, role: "Spec Create Role" },
      ctx.ctx,
    );
    roleId = role.id;
  });

  it("membuat user dengan 2 role (junction), password default demo, wajib ganti saat login", async () => {
    // DTO tervalidasi schema packages (zod) — jalur yang sama dengan controller.
    const dto = await parseWith(createUserSchema, {
      username: USERNAME,
      fullName: "Spec Create User",
      department: "QA",
      roleIds: [roleId, 2], // role spek + operator seed (multi-role)
      isActive: true,
    });
    const view = await ctx.users.create(dto, ctx.ctx);

    expect(view.username).toBe(USERNAME);
    // v2: SEMUA role dipegang lewat junction — array {code, role}.
    expect(view.roles.map((r) => r.code).sort()).toEqual(
      [ROLE_CODE, "operator"].sort(),
    );
    expect(view.mustChangePassword).toBe(true);
    expect(view.isActive).toBe(true);

    const [row] = await ctx.db
      .select()
      .from(coreUsers)
      .where(eq(coreUsers.id, view.id));
    expect(row).toBeDefined();
    expect(row.passwordHash).toBe("nexgea123"); // port mock — di-hash core/auth saat login pertama
    expect(row.mustChangePassword).toBe(true);

    const junctions = await ctx.db
      .select()
      .from(coreUsersRoles)
      .where(eq(coreUsersRoles.idCoreUsers, view.id));
    expect(junctions.map((j) => j.idCoreRoles).sort()).toEqual(
      [roleId, 2].sort(),
    );
    expect(
      junctions.every((j) => j.idCoreUsersAssignedBy === ctx.ctx.actor.id),
    ).toBe(true);
  });

  it("menulis audit trail create dengan aktor dari JWT", async () => {
    const [user] = await ctx.db
      .select()
      .from(coreUsers)
      .where(eq(coreUsers.username, USERNAME));
    const audits = await ctx.db
      .select()
      .from(coreAuditTrail)
      .where(eq(coreAuditTrail.entityId, String(user.id)));
    const create = audits.find(
      (a) => a.entityType === "user" && a.action === "create",
    );
    expect(create).toBeDefined();
    expect(create?.afterValue).toMatchObject({ username: USERNAME });
    expect(create?.actorName).toBe(ctx.ctx.actor.username); // aktor dari ctx (JWT), bukan payload
  });

  it("menolak username duplikat (409 SYS-409)", async () => {
    await expect(
      ctx.users.create(
        {
          username: USERNAME,
          fullName: "Duplikat",
          department: "QA",
          roleIds: [roleId],
        },
        ctx.ctx,
      ),
    ).rejects.toMatchObject({ code: "SYS-409", status: 409 });
  });

  it("menolak role yang tidak ada (404 SYS-404)", async () => {
    await expect(
      ctx.users.create(
        {
          username: `${USERNAME}_x`,
          fullName: "Ghost",
          department: "QA",
          roleIds: [999999],
        },
        ctx.ctx,
      ),
    ).rejects.toMatchObject({ code: "SYS-404" });
  });

  it("detail user memuat effectivePermissions dari compiler (string kode)", async () => {
    const [user] = await ctx.db
      .select()
      .from(coreUsers)
      .where(eq(coreUsers.username, USERNAME));
    const detail = await ctx.users.getDetail(String(user.id));
    expect(Array.isArray(detail.effectivePermissions)).toBe(true);
    expect(detail.user.roles.length).toBe(2);
  });

  it("generateTemporaryPassword berformat Nxg-xxxx-xxxx tanpa karakter ambigu", () => {
    const pwd = generateTemporaryPassword();
    expect(pwd).toMatch(/^Nxg-[a-km-np-z2-9]{4}-[a-km-np-z2-9]{4}$/i);
    expect(pwd).not.toMatch(/[0O1lI]/);
  });

  afterAll(async () => {
    // Kembalikan password sementara yang mungkin tertulis oleh spec lain, lalu hapus user & role test.
    const [user] = await ctx.db
      .select()
      .from(coreUsers)
      .where(eq(coreUsers.username, USERNAME));
    if (user) {
      await ctx.db
        .delete(corePasswordHistory)
        .where(eq(corePasswordHistory.idCoreUsers, user.id));
    }
    await cleanupTestUser(ctx.db, USERNAME);
    // Bersihkan junction operator×user yang mungkin tersisa (CASCADE by user sudah).
    await ctx.db
      .delete(coreUsersRoles)
      .where(inArray(coreUsersRoles.idCoreRoles, [roleId]));
    await cleanupTestRole(ctx.db, ROLE_CODE);
    ctx.compiler.invalidateAll();
    await closeRbacTestContext(ctx);
  });
});

/** Tag untuk filter jest `-- rbac` dan jejak run. */
export const SPEC_CREATE_USER_RUN = USERNAME;
