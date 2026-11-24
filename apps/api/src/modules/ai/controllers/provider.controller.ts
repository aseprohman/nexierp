/**
 * Controller PROVIDER modul AI — CRUD provider LLM + uji koneksi (probe
 * /models) + uji model (panggilan nyata kecil via LlmService)
 * (`/ai/provider`; fitur provider — URI segmen-2).
 *
 * Permukaan HTTP murni (pola shipment/master.controller): guard RBAC
 * route-centric TANPA @RequirePermission — kode permission dari URI
 * segmen-2 + nama handler (`ai.provider.<handler>`); parse zod satu sumber
 * (@nexierp/schemas + override types/), envelope `{ data, meta? }`, error
 * berkode AI-xxx (problem+json). Optimistic lock STD-07 TANPA If-Match —
 * `version` dari body (kontrak gaya wa). View TIDAK PERNAH memuat api_key
 * (hanya boolean `apiKeyDisimpan` — BR01 write-only).
 */
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import { JwtAuthGuard, type RequestLike } from "@/core/auth";
import { CurrentUser, PermissionsGuard, type AuthenticatedUser } from "@/core/rbac";
import {
  ApiAuthProblems,
  ApiFilterQuery,
  ApiIdParam,
  ApiPageQueries,
  ApiProblem,
  ApiProblem400,
  ApiProblem403,
  ApiProblem404,
  ApiProblem409,
  ApiZodBody,
  ApiZodOk,
  parseWith,
} from "@/core/common";
import {
  providerAiCreateSchema,
  providerAiUpdateSchema,
  providerAiViewSchema,
  ujiModelAiSchema,
  ujiModelHasilAiViewSchema,
} from "@nexierp/schemas";

import { mutationCtx } from "@/modules/ai/shared/views";
import { ProviderService } from "@/modules/ai/services/provider.service";
import { providerAiHapusSchema, providerAiUjiSchema } from "@/modules/ai/types/provider-types";

@ApiTags("ai")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("ai/provider")
export class ProviderController {
  constructor(private readonly svc: ProviderService) {}

  @Get()
  @ApiPageQueries()
  @ApiFilterQuery("status", "DRAFT / DIUJI / AKTIF / DINONAKTIFKAN (STATUS_KONFIGURASI_AI).")
  @ApiZodOk({
    data: z.array(providerAiViewSchema),
    meta: true,
    description:
      "Halaman provider LLM (view TANPA api_key — hanya `apiKeyDisimpan`; BR01 write-only).",
  })
  @ApiAuthProblems()
  @ApiProblem400("Query tidak valid (AI-002).")
  async list(@Query() query: unknown) {
    return await this.svc.daftar(query);
  }

  @Post()
  @ApiZodBody(
    providerAiCreateSchema,
    "Provider LLM baru — apiKey plaintext write-only (dienkripsi AES-256-GCM server — BR01); kode duplikat hidup → 409 AI-001.",
  )
  @ApiZodOk({
    data: providerAiViewSchema,
    status: 201,
    description: "Provider dibuat (audit STD-01; api_key hanya boolean apiKeyDisimpan).",
  })
  @ApiAuthProblems()
  @ApiProblem400("Payload tidak valid (AI-002).")
  @ApiProblem409("Kode provider hidup sudah dipakai (AI-001).")
  async create(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(providerAiCreateSchema, body);
    return { data: await this.svc.buat(dto, mutationCtx(user, req)) };
  }

  @Patch(":id")
  @ApiIdParam()
  @ApiZodBody(
    providerAiUpdateSchema,
    "Ubah provider ber-version (STD-07) — apiKey nullish = tidak mengubah kunci tersimpan; apiKey null = HAPUS kunci.",
  )
  @ApiZodOk({
    data: providerAiViewSchema,
    description: "Provider diubah (version+1) — api_key tidak pernah kembali di view.",
  })
  @ApiAuthProblems()
  @ApiProblem400("Payload tidak valid (AI-002).")
  @ApiProblem404("Provider tidak ditemukan (AI-004).")
  @ApiProblem409("Versi bentrok (AI-003) / kode hidup bentrok (AI-001).")
  async update(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(providerAiUpdateSchema, body);
    return { data: await this.svc.ubah(id, dto, mutationCtx(user, req)) };
  }

  @Delete(":id")
  @ApiIdParam()
  @ApiZodBody(providerAiHapusSchema, "Hapus lunak ber-version (STD-07).")
  @ApiZodOk({
    data: z.object({ berhasil: z.literal(true) }),
    description: "Provider dihapus lunak — ditolak 409 AI-013 bila masih ada model hidup.",
  })
  @ApiAuthProblems()
  @ApiProblem400("Payload tidak valid (AI-002).")
  @ApiProblem403("Role tidak berwenang (RBAC).")
  @ApiProblem404("Provider tidak ditemukan (AI-004).")
  @ApiProblem409("Versi bentrok (AI-003) / masih ada model hidup (AI-013).")
  async remove(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(providerAiHapusSchema, body);
    return { data: await this.svc.hapus(id, dto, mutationCtx(user, req)) };
  }

  @Post(":id/uji-koneksi")
  @HttpCode(200)
  @ApiIdParam()
  @ApiZodBody(
    providerAiUjiSchema,
    "Body opsional {version} — probe GET {baseUrl}/models via adapter (timeout 15 dtk); DRAFT lulus → DIUJI.",
  )
  @ApiZodOk({
    data: z.object({ hasil: z.enum(["LULUS", "GAGAL"]), detail: z.string() }),
    description:
      "Uji koneksi — 2xx → LULUS (DRAFT naik DIUJI); gagal jaringan → 502 AI-007, ditolak vendor → 422 AI-007.",
  })
  @ApiAuthProblems()
  @ApiProblem400("Payload tidak valid (AI-002).")
  @ApiProblem404("Provider tidak ditemukan (AI-004).")
  @ApiProblem409("Versi bentrok (AI-003).")
  @ApiProblem(422, "Tanpa base_url/kunci (AI-005/AI-006) / vendor menolak (AI-007).")
  @ApiProblem(502, "Vendor tidak merespons — jaringan/timeout (AI-007).")
  async ujiKoneksi(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(providerAiUjiSchema, body);
    return {
      data: await this.svc.ujiKoneksi(id, dto, mutationCtx(user, req)),
    };
  }

  @Post(":id/uji-model")
  @HttpCode(200)
  @ApiIdParam()
  @ApiZodBody(
    ujiModelAiSchema,
    "Uji PROVIDER + model terpilih dalam SATU aksi — panggilan NYATA kecil ke vendor (prompt \"ping\", max_tokens 16) via jalur pemakaian (sumber UJI_KONEKSI, biaya kecil tercatat, budget pre-check berjalan); version = optimistic lock provider opsional.",
  )
  @ApiZodOk({
    data: ujiModelHasilAiViewSchema,
    description:
      "Diagnostik tanpa exception — LULUS (detail cuplikan jawaban; teks/biaya/mataUang/durasiMs terisi) ATAU GAGAL (detail menjelaskan; sisanya null); status provider TIDAK diubah.",
  })
  @ApiAuthProblems()
  @ApiProblem400("Payload tidak valid (AI-002).")
  @ApiProblem404("Provider/model tidak ditemukan (AI-004).")
  @ApiProblem409("Versi bentrok (AI-003).")
  @ApiProblem(
    422,
    "Provider tidak AKTIF / tanpa kunci terdekripsi (AI-005/AI-006) / model bukan milik provider (AI-002).",
  )
  @ApiProblem(
    502,
    "Tidak pernah dilempar — kegagalan vendor AI-007 dikembalikan sebagai body {hasil:\"GAGAL\"} (uji = diagnostik).",
  )
  async ujiModel(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(ujiModelAiSchema, body);
    return {
      data: await this.svc.ujiModel(id, dto, mutationCtx(user, req)),
    };
  }
}
