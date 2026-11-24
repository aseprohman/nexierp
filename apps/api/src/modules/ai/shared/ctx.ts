/**
 * Konteks mutasi jalur TANPA sesi modul AI (pola `wa/shared/ctx` +
 * `shipment/shared/ctx`) — dipakai pemanggil LLM tanpa sesi pengguna
 * (facade lintas-modul AI_LLM_SERVICE untuk job WA chatbot, dll).
 *
 * Endpoint ber-sesi memakai `mutationCtx(user, req)` dari `shared/views`.
 */
import { mutationCtxSistem, type MutationContext } from "@/modules/ai/shared/views";

/** Konteks mutasi sistem — aktor tanpa sesi (actorName "sistem", STD-01). */
export const CTX_SISTEM: MutationContext = mutationCtxSistem();
