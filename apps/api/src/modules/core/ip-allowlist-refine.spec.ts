/**
 * Unit spec IP allowlist — refine `createIpAllowlistRuleSchema` (minimal
 * satu target = CHECK DDL `core_ip_allowlist_target_required`; format CIDR
 * IPv4). Murni zod — TANPA DB.
 */
import { createIpAllowlistRuleSchema } from "@nexierp/schemas";

describe("createIpAllowlistRuleSchema (port addIpAllowlistRule mock)", () => {
  it("menolak aturan tanpa role DAN tanpa user (CHECK target_required)", () => {
    const result = createIpAllowlistRuleSchema.safeParse({
      roleCode: null,
      userId: null,
      cidr: "10.10.4.0/24",
      note: null,
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const messages = result.error.issues.map((i) => i.message).join(" ");
      expect(messages).toContain("wajib menyasar role atau user");
    }
  });

  it("menerima aturan ber-target role", () => {
    expect(
      createIpAllowlistRuleSchema.safeParse({
        roleCode: "finance_manager",
        userId: null,
        cidr: "10.10.4.0/24",
      }).success,
    ).toBe(true);
  });

  it("menerima aturan ber-target user", () => {
    expect(
      createIpAllowlistRuleSchema.safeParse({
        roleCode: null,
        userId: 5,
        cidr: "103.22.200.1",
      }).success,
    ).toBe(true);
  });

  it("menolak CIDR tidak valid (bukan IPv4 / prefix > 32)", () => {
    expect(
      createIpAllowlistRuleSchema.safeParse({
        roleCode: "admin",
        cidr: "bukan-ip",
      }).success,
    ).toBe(false);
    expect(
      createIpAllowlistRuleSchema.safeParse({
        roleCode: "admin",
        cidr: "10.0.0.0/40",
      }).success,
    ).toBe(false);
    // IPv6 juga ditolak (schema membatasi IPv4).
    expect(
      createIpAllowlistRuleSchema.safeParse({
        roleCode: "admin",
        cidr: "2001:db8::/32",
      }).success,
    ).toBe(false);
  });

  it("menolak note > 200 karakter", () => {
    expect(
      createIpAllowlistRuleSchema.safeParse({
        userId: 1,
        cidr: "10.0.0.0/8",
        note: "x".repeat(201),
      }).success,
    ).toBe(false);
  });
});
