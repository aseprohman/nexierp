/**
 * Konteks mutasi jalur TANPA sesi modul ECOM (pola `shipment/shared/ctx.ts`) —
 * dipakai job sweep (F-sweep), pemroses outbox (M52/M56/M24), dan
 * autoprovision member. Endpoint ber-sesi memakai `mutationCtx(user, req)`
 * dari `shared/views`.
 */
import { mutationCtxSistem, type MutationContext } from "@/modules/ecom/shared/views";

/** Konteks mutasi sistem — aktor tanpa sesi (actorName "sistem", STD-01). */
export const CTX_SISTEM: MutationContext = mutationCtxSistem();

/** Konteks mutasi atas nama gateway — audit actorName "pgw-outbox". */
export function ctxPgwOutbox(): MutationContext {
  return { actor: null, actorName: "pgw-outbox" };
}

/** Konteks mutasi atas nama relasi SLS — audit actorName "sls-outbox". */
export function ctxSlsOutbox(): MutationContext {
  return { actor: null, actorName: "sls-outbox" };
}

/** Konteks mutasi atas nama kurir SHP — audit actorName "shp-outbox". */
export function ctxShpOutbox(): MutationContext {
  return { actor: null, actorName: "shp-outbox" };
}
