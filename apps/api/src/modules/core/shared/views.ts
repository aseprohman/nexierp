// shared/views — util wire lintas-fitur modul core (dipindah verbatim dari rbac/rbac.views.ts; file sumber dihapus pada gelombang konsolidasi).
import { ApiHeader } from "@nestjs/swagger";
import { DomainError } from "@/core/common";
import type { AuditActor } from "@/core/audit";
import type { AuthenticatedUser } from "@/core/rbac";
import { ipOf, type RequestLike, userAgentOf } from "@/core/auth";

/* ------------------------------------------------------------------ */
/* Util waktu & param                                                  */
/* ------------------------------------------------------------------ */

/** Date → ISO-8601 offset; null/undefined diteruskan (kolom nullable). */
export function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

/** Date → ISO-8601 offset; wajib terisi (kolom NOT NULL). */
export function isoRequired(value: Date): string {
  return value.toISOString();
}

/** Parse param id numerik — 400 VAL-400 bila bukan bilangan bulat positif. */
export function parseIdParam(raw: string, field = "id"): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 1) {
    throw DomainError.validation([
      { field, message: `Harus bilangan bulat >= 1 (diterima: ${raw}).` },
    ]);
  }
  return id;
}

/* ------------------------------------------------------------------ */
/* Konteks mutasi (aktor dari JWT + request asli)                      */
/* ------------------------------------------------------------------ */

/** Konteks mutasi — dibangun controller dari @CurrentUser() + request. */
export interface MutationContext {
  actor: AuthenticatedUser;
  ipAddress?: string;
  userAgent?: string;
}

/** Aktor audit — SUMBER AKTOR WAJIB dari JWT, bukan payload client (P1). */
export function mutationActor(ctx: MutationContext): AuditActor {
  return {
    idCoreUsers: ctx.actor?.id ?? null,
    actorName: ctx.actor?.username ?? "system",
    ipAddress: ctx.ipAddress,
    userAgent: ctx.userAgent,
  };
}

/**
 * Konteks mutasi dari request Fastify — controller memanggil:
 * `mutationCtx(user, req)`.
 */
export function mutationCtx(
  user: AuthenticatedUser | undefined,
  req: RequestLike,
): MutationContext {
  return {
    actor: user ?? { id: 0, username: "system", sessionId: 0 },
    ipAddress: ipOf(req),
    userAgent: userAgentOf(req),
  };
}

/* ------------------------------------------------------------------ */
/* Optimistic lock (If-Match)                                          */
/* ------------------------------------------------------------------ */

/**
 * `If-Match` → nomor `version` (menerima bentuk mentah `42` maupun ETag
 * berkutip `"42"`). Header absen → undefined (fallback `version` body;
 * mutasi tetap diproses — klien tanpa If-Match tidak diblokir, tapi tidak
 * dilindungi lost update).
 */
export function ifMatchVersion(req: RequestLike): number | undefined {
  const raw = req.headers["if-match"];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value == null || value === "") return undefined;
  const parsed = Number(String(value).replaceAll('"', "").trim());
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw DomainError.validation([
      {
        field: "If-Match",
        message: 'Header If-Match harus berisi nomor version (mis. "42").',
      },
    ]);
  }
  return parsed;
}

/** Header If-Match opsional utk endpoint ber-version (swagger). */
export const IfMatchHeader = () =>
  ApiHeader({
    name: "If-Match",
    required: false,
    description:
      "Nomor `version` hasil GET terakhir — tidak cocok → 412 SYS-412. Bila absen, `version` body dipakai.",
    schema: { type: "string", example: '"1"' },
  });
