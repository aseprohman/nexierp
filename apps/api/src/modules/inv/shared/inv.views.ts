/**
 * Mapper BARIS → VIEW modul INVENTORY + helper aktor/param — mengikuti pola
 * `modules/core/rbac/rbac.views.ts`.
 *
 * Kontrak VIEW = `@nexierp/schemas` inv/views.ts (kunci cermin respons —
 * guard G8). Konvensi waktu: `timestamptz` drizzle keluar sebagai `Date` —
 * VIEW mengirim string ISO-8601 (`toISOString`); numeric PG → number (mapper
 * `angka`), nullable sesuai DDL.
 */
import { DomainError } from "@/core/common";
import { ipOf, type RequestLike, userAgentOf } from "@/core/auth";
import type { AuditActor } from "@/core/audit";
import type { AuthenticatedUser } from "@/core/rbac";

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
/* Util numeric (numeric PG → number)                                  */
/* ------------------------------------------------------------------ */

/** numeric(18,4)/(18,6) drizzle keluar string — konversi ke number/null. */
export function angka(value: string | null | undefined): number | null {
  return value == null ? null : Number(value);
}

/** numeric NOT NULL → number (fallback 0). */
export function angka0(value: string | null | undefined): number {
  return value == null ? 0 : Number(value);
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

/** Konteks mutasi dari request Fastify — controller memanggil `mutationCtx(user, req)`. */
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

/** Id user aktor (null = sistem) — untuk kolom pelaksana/penyusun. */
export function actorId(ctx: MutationContext): number | null {
  return ctx.actor?.id && ctx.actor.id > 0 ? ctx.actor.id : null;
}

/**
 * Id user aktor — LONGGAR (tanpa guard `id > 0`): meneruskan apa pun
 * (`?? null`). Versi ketat `actorId` di atas menolak id 0; semantik keduanya
 * sengaja berbeda dan dipertahankan verbatim dari operasi/mutasi.service
 * (penyamaan semantik bukan cakupan refactor slim inv).
 */
export function actorIdLonggar(ctx: MutationContext): number | null {
  return ctx.actor?.id ?? null;
}

/* ------------------------------------------------------------------ */
/* Util query umum                                                     */
/* ------------------------------------------------------------------ */

/** Parse string CSV id (`?produkIds=1,2,3`) → array angka (400 bila salah). */
export function parseIdCsv(raw: string | undefined, field: string): number[] {
  if (raw == null || raw.trim() === "") return [];
  const ids = raw.split(",").map((s) => Number(s.trim()));
  if (ids.some((n) => !Number.isInteger(n) || n < 1)) {
    throw DomainError.validation([
      { field, message: `Berisi id bilangan bulat >= 1 dipisah koma (diterima: ${raw}).` },
    ]);
  }
  return ids;
}

/** Batas tanggal string (yyyy-mm-dd) → awal/akhir hari (inclusive). */
export function rentangTanggal(dari: string, sampai: string): { awal: Date; akhir: Date } {
  const awal = new Date(`${dari}T00:00:00`);
  const akhir = new Date(`${sampai}T23:59:59.999`);
  if (Number.isNaN(awal.getTime()) || Number.isNaN(akhir.getTime())) {
    throw DomainError.validation([
      { field: "tanggalDari", message: "Format tanggal tidak valid (yyyy-mm-dd)." },
    ]);
  }
  return { awal, akhir };
}

/** Param `:id` endpoint — fallback angka positif setelah cipher.tryDecryptId;
 *  token rusak/palsu yang lolos dekripsi = tidak mungkin (null → cek angka),
 *  angka tidak sah → 400 VAL-400 (pola parseIdParam purchasing.views). */
export function parseIdPositif(raw: string): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw DomainError.badRequest(`Param id '${raw}' tidak sah.`);
  }
  return id;
}
