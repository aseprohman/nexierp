/**
 * Spec IAM MENUS — IamMenusService CRUD core_menus + REPLACE junction
 * core_roles_menus (PUT /system/menus/:roleId/roles).
 * Jalankan: DATABASE_URL=...nexierp_test pnpm --filter api test -- iam
 * Spec menyiapkan precondisinya sendiri (menu + role temporer prefix f1spec…)
 * dan membersihkan sendiri di afterAll.
 */
import { eq } from "drizzle-orm";

import { coreAuditTrail, coreRolesMenus } from "@/core/database/schema/core";

import {
  cleanupTestMenus,
  cleanupTestRole,
  closeRbacTestContext,
  createRbacTestContext,
  type RbacTestContext,
} from "@/modules/core/testing/rbac.spec-helper";

const RUN = Date.now();
const ROLE_CODE = `f1spec_menu_${RUN}`;

describe("IamMenusService — CRUD menu + REPLACE role×menu (v2)", () => {
  let ctx: RbacTestContext;
  let roleId = 0;
  let parentId = 0;
  let childId = 0;
  const menuIds = () => [parentId, childId].filter((n) => n > 0);

  beforeAll(async () => {
    ctx = await createRbacTestContext();
    const role = await ctx.roles.create(
      { code: ROLE_CODE, role: "Spec Menu Role" },
      ctx.ctx,
    );
    roleId = role.id;
  });

  it("POST menu parent + child (parent divalidasi) → view sesuai menuSchema", async () => {
    const parent = await ctx.iam.menus.create(
      { text: `f1spec parent ${RUN}`, order: 90 },
      ctx.ctx,
    );
    parentId = parent.id;
    expect(parent).toMatchObject({
      text: `f1spec parent ${RUN}`,
      parent: null,
      order: 90,
    });

    const child = await ctx.iam.menus.create(
      {
        text: `f1spec child ${RUN}`,
        parent: parentId,
        urlPath: `/f1spec/${RUN}`,
        order: 1,
      },
      ctx.ctx,
    );
    childId = child.id;
    expect(child.parent).toBe(parentId);

    // parent tidak ada → 404
    await expect(
      ctx.iam.menus.create({ text: "yatim", parent: 999999999 }, ctx.ctx),
    ).rejects.toMatchObject({ code: "SYS-404" });
  });

  it("?tree=1 → nested menuTreeNode (parent.children berisi child)", async () => {
    const tree = await ctx.iam.menus.listTree();
    const node = tree.find((n) => n.id === parentId);
    expect(node).toBeDefined();
    expect(node!.children.map((c) => c.id)).toContain(childId);
  });

  it("PATCH menu — ubah text & order", async () => {
    const updated = await ctx.iam.menus.update(
      String(childId),
      { text: `f1spec child2 ${RUN}`, order: 2 },
      ctx.ctx,
    );
    expect(updated).toMatchObject({
      id: childId,
      text: `f1spec child2 ${RUN}`,
      order: 2,
    });
  });

  it("PUT /:roleId/roles REPLACE — junction tepat menuIds; replace kedua menggantikan", async () => {
    const first = await ctx.iam.menus.assignMenusToRole(
      String(roleId),
      { roleId, menuIds: [parentId, childId] },
      ctx.ctx,
    );
    expect(first.menuIds.sort()).toEqual([parentId, childId].sort());
    let rows = await ctx.db
      .select()
      .from(coreRolesMenus)
      .where(eq(coreRolesMenus.idCoreRoles, roleId));
    expect(rows.map((r) => r.idCoreMenus).sort()).toEqual(
      [parentId, childId].sort(),
    );

    const second = await ctx.iam.menus.assignMenusToRole(
      String(roleId),
      { roleId, menuIds: [childId] },
      ctx.ctx,
    );
    expect(second.menuIds).toEqual([childId]);
    rows = await ctx.db
      .select()
      .from(coreRolesMenus)
      .where(eq(coreRolesMenus.idCoreRoles, roleId));
    expect(rows.map((r) => r.idCoreMenus)).toEqual([childId]);
  });

  it("PUT roleId body ≠ path → 400 VAL-400; menuIds tak dikenal → 404 SYS-404", async () => {
    await expect(
      ctx.iam.menus.assignMenusToRole(
        String(roleId),
        { roleId: 999999999, menuIds: [] },
        ctx.ctx,
      ),
    ).rejects.toMatchObject({ code: "VAL-400" });
    await expect(
      ctx.iam.menus.assignMenusToRole(
        String(roleId),
        { roleId, menuIds: [999999999] },
        ctx.ctx,
      ),
    ).rejects.toMatchObject({ code: "SYS-404" });
  });

  it("DELETE menu yang masih dipegang role → 409 SYS-409; setelah lepas → ok", async () => {
    // child masih dipegang role dari spec REPLACE sebelumnya.
    await expect(
      ctx.iam.menus.remove(String(childId), ctx.ctx),
    ).rejects.toMatchObject({
      code: "SYS-409",
    });
    // Lepas semua menu role (REPLACE []).
    await ctx.iam.menus.assignMenusToRole(
      String(roleId),
      { roleId, menuIds: [] },
      ctx.ctx,
    );
    const rows = await ctx.db
      .select()
      .from(coreRolesMenus)
      .where(eq(coreRolesMenus.idCoreRoles, roleId));
    expect(rows).toHaveLength(0);
  });

  it("audit iam_menu action assign_roles tertulis dengan aktor JWT", async () => {
    const audits = await ctx.db
      .select()
      .from(coreAuditTrail)
      .where(eq(coreAuditTrail.entityType, "iam_menu"));
    // Ambil ENTRI TERAKHIR role spek (audit append-only berisi entri run lain).
    const entries = audits
      .filter(
        (a) =>
          a.action === "assign_roles" &&
          a.entityId === ROLE_CODE &&
          a.actorName === ctx.ctx.actor.username,
      )
      .sort((a, b) => a.id - b.id); // urut id — entri append-only berurutan
    expect(entries.length).toBeGreaterThanOrEqual(3); // [p,c], [c], []
    expect(entries[0]?.afterValue).toMatchObject({
      menu_ids: menuIds().sort((a, b) => a - b),
    });
    expect(entries[entries.length - 1]?.afterValue).toMatchObject({
      menu_ids: [],
    }); // REPLACE [] terakhir
  });

  afterAll(async () => {
    // Bersihkan junction sisa (RESTRICT) lalu menu & role spek.
    await ctx.db
      .delete(coreRolesMenus)
      .where(eq(coreRolesMenus.idCoreRoles, roleId));
    await cleanupTestMenus(ctx.db, menuIds()); // parent dulu (child cascade)
    await cleanupTestRole(ctx.db, ROLE_CODE);
    ctx.compiler.invalidateAll();
    await closeRbacTestContext(ctx);
  });
});
