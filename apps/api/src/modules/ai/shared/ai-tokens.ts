/**
 * Token injection lintas-modul AI — pola `shp-tokens.ts`/`pgw-tokens.ts`.
 * Nilai = Symbol stabil; provider alias hidup di `ai.module.ts` (useExisting).
 * Modul lain (WA chatbot, dll) memanggil LlmService in-process via token
 * TANPA import klas konkret (anti siklus NestJS).
 */

/**
 * Facade `LlmService` — panggilan LLM + pencatatan pemakaian in-process
 * (konsumen WA chatbot kelak memakai ini; sumber pemakaian dibawa pemanggil,
 * entity_id_sumber = pesan/percakapan WA — pola PGW Tier B).
 */
export const AI_LLM_SERVICE = Symbol("AI_LLM_SERVICE");
