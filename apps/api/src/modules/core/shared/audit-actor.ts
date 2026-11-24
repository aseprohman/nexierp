// shared/audit-actor — pembangun aktor audit dari JWT + request (dipindah verbatim dari security/audit-actor.ts; file sumber dihapus pada gelombang konsolidasi).
/**
 * Helper aktor audit domain system — aktor WAJIB dibangun dari `req.user`
 * (terpasang JwtAuthGuard), bukan payload client (kontrak kernel AuditService).
 */
import type { AuditActor } from "@/core/audit";
import type { AuthenticatedUser } from "@/core/rbac";
import { ipOf, type RequestLike, userAgentOf } from "@/core/auth";

/**
 * Bangun `AuditActor` dari user JWT + request Fastify.
 * `actorName` memakai username (JWT tidak membawa nama lengkap — mockup
 * memakai `user.name`; catatan deviasi port).
 */
export function auditActor(
  user: AuthenticatedUser,
  req: RequestLike,
): AuditActor {
  return {
    idCoreUsers: user.id,
    actorName: user.username,
    ipAddress: ipOf(req),
    userAgent: userAgentOf(req),
  };
}
