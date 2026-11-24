/**
 * Util & konteks mutasi lintas-fitur modul AI (AI LLM PROVIDER) — pola
 * persis `wa/shared/views.ts` (yang meniru shipment/pgw). HANYA util yang
 * benar-benar lintas-fitur (konvensi time/numeric/konteks/error DB); mapper
 * ROW → VIEW spesifik per fitur hidup di file repository fiturnya — kontrak
 * VIEW = `@nexierp/schemas` ai/views.ts (guard G8).
 *
 * Konvensi waktu: `timestamptz` drizzle → `Date` — VIEW mengirim ISO-8601;
 * numeric PG (uang 18,4/18,6, faktor 6,2) → string saat baca — mapper
 * repository WAJIB konversi Number(); string `.toFixed()` saat MENULIS
 * kolom numeric. `date` (mulai_berlaku) keluar string "YYYY-MM-DD" langsung.
 *
 * Aktor BOLEH KOSONG — pemanggil LLM tanpa sesi (job/facade lintas-modul)
 * memakai CTX_SISTEM; audit tetap tercatat actorName "sistem".
 */
import { DomainError } from "@/core/common";
import { ipOf, type RequestLike, userAgentOf } from "@/core/auth";
import type { AuditActor } from "@/core/audit";
import type { AuthenticatedUser } from "@/core/rbac";
import { KODE_ERROR_AI } from "@nexierp/schemas";

/* ------------------------------------------------------------------ */
/* Util waktu & param                                                  */
/* ------------------------------------------------------------------ */

/** Date → ISO-8601; null/undefined diteruskan (kolom nullable). */
export function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

/** Date → ISO-8601; wajib terisi (kolom NOT NULL). */
export function isoRequired(value: Date): string {
  return value.toISOString();
}

/** Tanggal UTC ISO (YYYY-MM-DD) dari waktu — pemilihan harga berlaku. */
export function tanggalIsoDariWaktu(waktu: Date): string {
  return waktu.toISOString().slice(0, 10);
}

/** Parse param id numerik — 400 AI-002 bila bukan bilangan bulat positif. */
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

/** numeric drizzle keluar string — konversi ke number/null. */
export function angka(value: string | null | undefined): number | null {
  return value == null ? null : Number(value);
}

/** numeric NOT NULL → number (fallback 0 — snapshot harga/faktor ledger). */
export function angka0(value: string | null | undefined): number {
  return value == null ? 0 : Number(value);
}

/* ------------------------------------------------------------------ */
/* Konteks mutasi (aktor dari JWT + request asli; sistem bila tanpa sesi) */
/* ------------------------------------------------------------------ */

export interface MutationContext {
  /** null = tanpa sesi (job / facade lintas-modul) — aktor "sistem". */
  actor: AuthenticatedUser | null;
  /** Override nama aktor bila bukan sesi (mis. "sistem"). */
  actorName?: string;
  ipAddress?: string;
  userAgent?: string;
}

/** Aktor audit — SUMBER AKTOR WAJIB dari JWT, bukan payload client (P1). */
export function mutationActor(ctx: MutationContext): AuditActor {
  return {
    idCoreUsers: ctx.actor?.id ?? null,
    actorName: ctx.actorName ?? ctx.actor?.username ?? "sistem",
    ipAddress: ctx.ipAddress,
    userAgent: ctx.userAgent,
  };
}

/** Konteks mutasi dari request Fastify — controller memanggil `mutationCtx(user, req)`. */
export function mutationCtx(
  user: AuthenticatedUser | undefined,
  req: RequestLike,
): MutationContext & { actor: AuthenticatedUser } {
  if (!user) {
    throw DomainError.unauthorized("Konteks pengguna tidak ditemukan pada request.");
  }
  return { actor: user, ipAddress: ipOf(req), userAgent: userAgentOf(req) };
}

/** Konteks mutasi TANPA sesi — job / facade lintas-modul (pola pgw-transaksi.ctx). */
export function mutationCtxSistem(ipAddress?: string, userAgent?: string): MutationContext {
  return { actor: null, actorName: "sistem", ipAddress, userAgent };
}

/* ------------------------------------------------------------------ */
/* Error DB → error berkode                                            */
/* ------------------------------------------------------------------ */

/** Kode error PG (23505/…) dari error drizzle — pola persis `kodeWa`/`kodeShp`. */
export function kodePgAi(err: unknown): string {
  return (
    (err as { code?: string; cause?: { code?: string } })?.code ??
    (err as { cause?: { code?: string } })?.cause?.code ??
    ""
  );
}

/**
 * Pembungkus 23505 (unique violation — kode provider/model hidup, pasangan
 * (model, mulai_berlaku) harga, entity_id) → error berkode AI (mengembalikan
 * DomainError 409 AI-001 bila `err` berkode 23505; `null` bila bukan —
 * pemanggil WAJIB re-throw error asli, tidak menelan).
 */
export function kodeAi(err: unknown, detail?: string): DomainError | null {
  if (kodePgAi(err) !== "23505") return null;
  return DomainError.conflict(
    detail ??
      "Data bentrok kunci unik — kemungkinan permintaan duplikat; muat ulang lalu ulangi (AI-001).",
    KODE_ERROR_AI.UNIK_BENTROK,
  );
}
