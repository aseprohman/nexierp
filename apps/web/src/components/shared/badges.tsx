"use client";

import { Badge } from "@/components/ui/badge";
import type { AuditSeverity } from "@nexierp/schemas";

/** Badge severity core_audit_severity (info | warning | critical). */
export function SeverityBadge({ severity }: { severity: AuditSeverity }) {
  if (severity === "critical") {
    return <Badge variant="destructive">critical</Badge>;
  }
  if (severity === "warning") {
    return <Badge variant="warning">warning</Badge>;
  }
  return <Badge variant="info">info</Badge>;
}

/** Badge status akun user — kombinasi kolom keamanan core_users. */
export function userStatusBadges(u: {
  isActive: boolean;
  lockedUntil: string | null;
  mustChangePassword: boolean;
  mfaEnabled: boolean;
}) {
  const badges: React.ReactNode[] = [];
  const locked = u.lockedUntil && new Date(u.lockedUntil) > new Date();
  if (locked) {
    badges.push(
      <Badge key="locked" variant="destructive">
        terkunci
      </Badge>,
    );
  }
  if (!u.isActive) {
    badges.push(
      <Badge key="inactive" variant="secondary">
        nonaktif
      </Badge>,
    );
  }
  if (u.isActive && !locked) {
    badges.push(
      <Badge key="active" variant="success">
        aktif
      </Badge>,
    );
  }
  if (u.mustChangePassword) {
    badges.push(
      <Badge key="pwd" variant="warning">
        ganti password
      </Badge>,
    );
  }
  if (u.mfaEnabled) {
    badges.push(
      <Badge key="mfa" variant="info">
        MFA
      </Badge>,
    );
  }
  return badges;
}

/** Warna tile ikon modul (mirror tone di config/modules.ts). */
export const MODULE_TONE: Record<string, string> = {
  inventory: "bg-blue-500",
  accounting: "bg-emerald-500",
  sales: "bg-orange-500",
  finance: "bg-amber-500",
  hr: "bg-rose-500",
  crm: "bg-violet-500",
  book: "bg-cyan-500",
  purchasing: "bg-slate-500",
  asset: "bg-teal-500",
  system: "bg-fuchsia-500",
};
