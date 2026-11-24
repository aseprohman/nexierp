/**
 * Controller PEMAKAIAN modul AI — ledger biaya panggilan LLM
 * (`/ai/pemakaian`; fitur pemakaian — JANTUNG MODUL): list, rekap bulanan
 * (KPI budget), catat manual, panggil LLM satu task.
 *
 * Permukaan HTTP murni: guard RBAC route-centric TANPA @RequirePermission;
 * parse zod satu sumber (@nexierp/schemas + override types/), envelope
 * `{ data, meta? }`, error berkode AI-xxx (problem+json).
 * Respons TIDAK PERNAH memuat token (view tanpa token & tanpa snapshot
 * harga — keputusan pemilik 2026-11-23; API/FE hanya menampilkan uang).
 */
import { Body, Controller, Get, HttpCode, Post, Query, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import { JwtAuthGuard, type RequestLike } from "@/core/auth";
import { CurrentUser, PermissionsGuard, type AuthenticatedUser } from "@/core/rbac";
import {
  ApiAuthProblems,
  ApiFilterQuery,
  ApiPageQueries,
  ApiProblem,
  ApiProblem400,
  ApiProblem404,
  ApiProblem409,
  ApiZodBody,
  ApiZodOk,
  parseWith,
} from "@/core/common";
import {
  pemakaianAiCatatSchema,
  pemakaianAiPanggilSchema,
  pemakaianAiViewSchema,
  rekapPemakaianAiViewSchema,
} from "@nexierp/schemas";

import { mutationCtx } from "@/modules/ai/shared/views";
import { LlmService } from "@/modules/ai/services/llm.service";
import { PemakaianService } from "@/modules/ai/services/pemakaian.service";
import { pemakaianAiPanggilViewSchema } from "@/modules/ai/types/pemakaian-types";

@ApiTags("ai")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("ai/pemakaian")
export class PemakaianController {
  constructor(
    private readonly svc: PemakaianService,
    private readonly llm: LlmService,
  ) {}

  /** GET rekap — dideklarasikan sebelum handler bercabang lain (kejelasan). */
  @Get("rekap")
  @ApiZodOk({
    data: rekapPemakaianAiViewSchema,
    description:
      "Rekap bulan kalendar berjalan — per model (biaya bulan ini + total + realisasi budget + lewatAmbang CFG-AI-02) & per sumber (biaya+panggilan).",
  })
  @ApiAuthProblems()
  async rekap() {
    return { data: await this.svc.rekap() };
  }

  @Get()
  @ApiPageQueries()
  @ApiFilterQuery("idAiModel", "Id numerik model — filter satu model.")
  @ApiFilterQuery("sumber", "Kode pemanggil (WA_CHATBOT / UJI_KONEKSI / EKSPERIMEN / bebas max 50).")
  @ApiFilterQuery("hasil", "BERHASIL / GAGAL (HASIL_PANGGILAN_AI).")
  @ApiFilterQuery("waktuAwal", "Tanggal UTC inklusif YYYY-MM-DD.")
  @ApiFilterQuery("waktuAkir", "Tanggal UTC inklusif YYYY-MM-DD.")
  @ApiZodOk({
    data: z.array(pemakaianAiViewSchema),
    meta: true,
    description:
      "Halaman ledger pemakaian (sort default waktu DESC) — TANPA kolom token & snapshot harga; hanya nilai uang.",
  })
  @ApiAuthProblems()
  @ApiProblem400("Query tidak valid (AI-002).")
  async list(@Query() query: unknown) {
    return await this.svc.daftar(query);
  }

  @Post("catat")
  @ApiZodBody(
    pemakaianAiCatatSchema,
    "Catat pemakaian satu task LLM selesai — biaya dihitung server (harga resmi × CFG-AI-01); hasil GAGAL → semua token 0 & biaya 0; model/provider wajib AKTIF.",
  )
  @ApiZodOk({
    data: pemakaianAiViewSchema,
    status: 201,
    description:
      "Baris ledger tercatat — respons TANPA token (view hanya nilai uang).",
  })
  @ApiAuthProblems()
  @ApiProblem400("Payload tidak valid (AI-002).")
  @ApiProblem404("Model/provider tidak ditemukan (AI-004).")
  @ApiProblem(422, "Model/provider tidak aktif (AI-010/AI-005) / harga tidak ada (AI-009).")
  async catat(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(pemakaianAiCatatSchema, body);
    return { data: await this.svc.catat(dto, mutationCtx(user, req)) };
  }

  @Post("panggil")
  @HttpCode(200)
  @ApiZodBody(
    pemakaianAiPanggilSchema,
    "Panggil LLM satu task (system + maks 40 pesan user/assistant) — pre-check budget (422 AI-008 bila terlampaui), lalu catat otomatis (biaya = harga resmi × CFG-AI-01).",
  )
  @ApiZodOk({
    data: pemakaianAiPanggilViewSchema,
    description:
      "Jawaban vendor + biaya — TANPA token (keputusan pemilik 2026-11-23); vendor gagal → 502 AI-007 (pemakaian GAGAL token 0 tercatat bila harga ada).",
  })
  @ApiAuthProblems()
  @ApiProblem400("Payload tidak valid (AI-002).")
  @ApiProblem404("Model tidak ditemukan (AI-004).")
  @ApiProblem409("Versi bentrok (AI-003).")
  @ApiProblem(422, "Model/provider tidak aktif, kunci kosong, budget lewat, harga tidak ada (AI-005/006/008/009/010).")
  @ApiProblem(502, "Vendor LLM gagal — cuplikan pesan vendor di detail (AI-007).")
  async panggil(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(pemakaianAiPanggilSchema, body);
    return { data: await this.llm.lengkapi(dto, mutationCtx(user, req)) };
  }
}
