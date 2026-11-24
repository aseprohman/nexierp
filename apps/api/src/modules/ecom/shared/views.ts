/**
 * Util & konteks mutasi modul ECOM (PORTAL TOKO ONLINE) — salin pola
 * `shipment/shared/views.ts` (mapper BARIS → VIEW per fitur hidup di file
 * fiturnya; kontrak VIEW = `@nexierp/schemas` ecom/views.ts — guard G8).
 *
 * Konvensi: timestamptz → Date → ISO-8601; numeric PG (uang 18,4 / persen
 * 18,6 / rating 3,2) → number saat BACA, `.toFixed(4)`/`.toFixed(6)` saat
 * MENULIS kolom numeric.
 *
 * Perbedaan dengan modul ber-sesi: aktor boleh kosong — sweep/jobs & pemroses
 * outbox berjalan tanpa sesi (aktor "sistem"); identitas pembeli portal
 * (member JWT core / tamu x-device-key) di-setel `identitasPembeli`.
 */
import { DomainError } from "@/core/common";
import { ipOf, type RequestLike, userAgentOf } from "@/core/auth";
import type { AuditActor } from "@/core/audit";
import type { AuthenticatedUser } from "@/core/rbac";
import type { NumberAllocation } from "@/core/numbering";
import { KODE_ERROR_ECOM } from "@nexierp/schemas";

import type { IdentitasPembeli } from "@/modules/ecom/types/ecom-types";

/* ------------------------------------------------------------------ */
/* Util waktu                                                          */
/* ------------------------------------------------------------------ */

/** Date → ISO-8601; null/undefined diteruskan (kolom nullable). */
export function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

/** Date → ISO-8601; wajib terisi (kolom NOT NULL). */
export function isoRequired(value: Date): string {
  return value.toISOString();
}

/** Date → yyyy-mm-dd (kolom date kupon; mode string drizzle). */
export function tanggalIso(value: Date): string {
  return value.toISOString().slice(0, 10);
}

/* ------------------------------------------------------------------ */
/* Util numeric (numeric PG → number)                                  */
/* ------------------------------------------------------------------ */

/** numeric(18,4)/(18,6)/(3,2) drizzle keluar string — konversi ke number/null. */
export function angka(value: string | null | undefined): number | null {
  return value == null ? null : Number(value);
}

/** numeric NOT NULL → number (fallback 0). */
export function angka0(value: string | null | undefined): number {
  return value == null ? 0 : Number(value);
}

/* ------------------------------------------------------------------ */
/* Konteks mutasi                                                      */
/* ------------------------------------------------------------------ */

export interface MutationContext {
  /** null = tanpa sesi (job sweep / pemroses outbox) — aktor "sistem". */
  actor: AuthenticatedUser | null;
  /** Override nama aktor bila bukan sesi (mis. "sistem", "member-<email>"). */
  actorName?: string;
  ipAddress?: string;
  userAgent?: string;
}

/** Aktor audit — SUMBER AKTOR WAJIB dari JWT, bukan payload client.
 *  Param struktural minimal (dipenuhi MutationContext ECOM & faset modul lain). */
export function mutationActor(ctx: {
  actor: { id: number; username: string } | null;
  actorName?: string;
  ipAddress?: string;
  userAgent?: string;
}): AuditActor {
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

/** Konteks mutasi TANPA sesi — job sweep / pemroses outbox / autoprovision. */
export function mutationCtxSistem(ipAddress?: string, userAgent?: string): MutationContext {
  return { actor: null, actorName: "sistem", ipAddress, userAgent };
}

/* ------------------------------------------------------------------ */
/* Identitas pembeli portal (member JWT / tamu x-device-key)           */
/* ------------------------------------------------------------------ */

/**
 * Setel identitas pembeli dari sesi portal (F03/F05/F09/F13):
 *  - JWT core valid → member (resolver autoprovision ECOM-BR16/D-16);
 *  - tanpa JWT + header `x-device-key` → tamu (CFG-ECOM-01).
 * Bila `wajibMember` dan tanpa member valid → 401.
 */
export function identitasPembeli(
  user: AuthenticatedUser | undefined,
  req: RequestLike,
): { idCoreUsers: number | null; sesiRef: string | null } {
  if (user?.id != null) return { idCoreUsers: user.id, sesiRef: null };
  const raw = req.headers["x-device-key"];
  const device = Array.isArray(raw) ? raw[0] : raw;
  if (device != null && device.trim().length >= 8) {
    return { idCoreUsers: null, sesiRef: device.trim().slice(0, 150) };
  }
  throw DomainError.unauthorized("Sesi pembeli tidak dikenal — login atau kirim header x-device-key.");
}

/** Identitas → IdentitasPembeli (setelah resolver member jalan). */
export function keIdentitasPembeli(
  setel: { idCoreUsers: number | null; sesiRef: string | null },
  member: { id: number; email: string; nama: string } | null,
): IdentitasPembeli {
  if (member != null) {
    return { idEcomMember: member.id, email: member.email, nama: member.nama, sesiRef: null };
  }
  return { idEcomMember: null, email: null, nama: null, sesiRef: setel.sesiRef };
}

/* ------------------------------------------------------------------ */
/* If-Match & penomoran                                                */
/* ------------------------------------------------------------------ */

/** If-Match → version (terima "42" maupun '"42"'); absen → fallback bodyVersion. */
export function ifMatchVersionEcom(req: RequestLike, bodyVersion?: number): number | undefined {
  const raw = req.headers["if-match"];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value == null || value === "") return bodyVersion;
  const parsed = Number(String(value).replaceAll('"', "").trim());
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw DomainError.validation([
      { field: "If-Match", message: 'Header If-Match harus berisi nomor version (mis. "42").' },
    ]);
  }
  return parsed;
}

/**
 * Render nomor dokumen ECOM dari alokasi counter penomoran CORE
 * (`WO-{yyyy}`, `KPN-{yyyy}`, `FLS-{yyyyMM}`, `RF-{yyyyMM}` — seed
 * seed-ecom-core.sql §2) — dukung template `{yyyyMM}` yang tidak dirender
 * NumberingService bawaan (pola `formatNomorShp`).
 */
export function formatNomorEcom(alloc: NumberAllocation, now: Date): string {
  const tahun = now.getUTCFullYear();
  const bulan = String(now.getUTCMonth() + 1).padStart(2, "0");
  const rendered = alloc.prefix
    .replaceAll("{yyyyMM}", `${tahun}${bulan}`)
    .replaceAll("{yyyy}", String(tahun))
    .replaceAll("{MMyy}", `${bulan}${String(tahun).slice(-2)}`)
    .replaceAll("{mmyy}", `${bulan}${String(tahun).slice(-2)}`);
  return `${rendered}${String(alloc.seq).padStart(alloc.padding, "0")}`;
}

/* ------------------------------------------------------------------ */
/* Error DB → error berkode                                            */
/* ------------------------------------------------------------------ */

/** Kode error PG dari error drizzle (pola `kodePgShp`). */
export function kodePgEcom(err: unknown): string {
  return (
    (err as { code?: string })?.code ??
    (err as { cause?: { code?: string } })?.cause?.code ??
    ""
  );
}

/** Nama constraint PG dari error drizzle (pembeda uq hidup). */
export function constraintPg(err: unknown): string {
  return (
    (err as { constraint?: string })?.constraint ??
    (err as { cause?: { constraint?: string } })?.cause?.constraint ??
    ""
  );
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

/** Kode error modul — re-ekspor kenyamanan pemakai controller/service. */
export { KODE_ERROR_ECOM };
