/**
 * Controller MODEL (+HARGA) modul AI — CRUD model LLM + daftar/insert harga
 * historis (`/ai/model`; fitur model — URI segmen-2; sub-path harga di kelas
 * yang sama — konvensi NestJS satu kelas = satu base path; handler `harga`
 * dideklarasikan SEBELUM `:id` agar tidak tertelan param path).
 *
 * Permukaan HTTP murni: guard RBAC route-centric TANPA @RequirePermission;
 * parse zod satu sumber (@nexierp/schemas + override types/), envelope
 * `{ data, meta? }`, error berkode AI-xxx (problem+json). Optimistic lock
 * STD-07 TANPA If-Match — `version` dari body (kontrak gaya wa).
 */
import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UseGuards } from "@nestjs/common";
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
  hargaAiBuatSchema,
  hargaAiViewSchema,
  modelAiCreateSchema,
  modelAiUpdateSchema,
  modelAiViewSchema,
} from "@nexierp/schemas";

import { mutationCtx } from "@/modules/ai/shared/views";
import { ModelService } from "@/modules/ai/services/model.service";
import { modelAiHapusSchema } from "@/modules/ai/types/model-types";

@ApiTags("ai")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("ai/model")
export class ModelController {
  constructor(private readonly svc: ModelService) {}

  @Get()
  @ApiPageQueries()
  @ApiFilterQuery("idAiProvider", "Id numerik provider — filter model satu vendor.")
  @ApiFilterQuery("status", "AKTIF / NONAKTIF (STATUS_AKTIF_AI).")
  @ApiZodOk({
    data: z.array(modelAiViewSchema),
    meta: true,
    description:
      "Halaman model LLM (join provider kode+nama; budgetBulanan DALAM UANG — number|null).",
  })
  @ApiAuthProblems()
  @ApiProblem400("Query tidak valid (AI-002).")
  async list(@Query() query: unknown) {
    return await this.svc.daftar(query);
  }

  /** GET harga — dideklarasikan SEBELUM handler `:id` (lihat header). */
  @Get("harga")
  @ApiPageQueries()
  @ApiFilterQuery("idAiModel", "Id numerik model — WAJIB (tanpa → 400 AI-002).")
  @ApiZodOk({
    data: z.array(hargaAiViewSchema),
    meta: true,
    description: "Halaman harga satu model — urut mulaiBerlaku DESC (harga terbaru dulu).",
  })
  @ApiAuthProblems()
  @ApiProblem400("Query idAiModel wajib / tidak valid (AI-002).")
  @ApiProblem404("Model tidak ditemukan (AI-004).")
  async listHarga(@Query() query: unknown) {
    return await this.svc.daftarHarga(query);
  }

  @Post()
  @ApiZodBody(
    modelAiCreateSchema,
    "Model LLM baru — provider wajib hidup (404 AI-004); (provider,kode) duplikat → 409 AI-001; budgetBulanan DALAM UANG (NULL = tanpa batas).",
  )
  @ApiZodOk({
    data: modelAiViewSchema,
    status: 201,
    description: "Model dibuat (audit STD-01).",
  })
  @ApiAuthProblems()
  @ApiProblem400("Payload tidak valid (AI-002).")
  @ApiProblem404("Provider tidak ditemukan (AI-004).")
  @ApiProblem409("Kode model hidup bentrok untuk provider ini (AI-001).")
  async create(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(modelAiCreateSchema, body);
    return { data: await this.svc.buat(dto, mutationCtx(user, req)) };
  }

  @Patch(":id")
  @ApiIdParam()
  @ApiZodBody(modelAiUpdateSchema, "Ubah model ber-version (STD-07) — budget DALAM UANG.")
  @ApiZodOk({ data: modelAiViewSchema, description: "Model diubah (version+1)." })
  @ApiAuthProblems()
  @ApiProblem400("Payload tidak valid (AI-002).")
  @ApiProblem404("Model tidak ditemukan (AI-004).")
  @ApiProblem409("Versi bentrok (AI-003) / kode hidup bentrok (AI-001).")
  async update(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(modelAiUpdateSchema, body);
    return { data: await this.svc.ubah(id, dto, mutationCtx(user, req)) };
  }

  @Delete(":id")
  @ApiIdParam()
  @ApiZodBody(modelAiHapusSchema, "Hapus lunak ber-version (STD-07).")
  @ApiZodOk({
    data: z.object({ berhasil: z.literal(true) }),
    description: "Model dihapus lunak — ditolak 409 AI-014 bila sudah dipakai ai_pemakaian.",
  })
  @ApiAuthProblems()
  @ApiProblem400("Payload tidak valid (AI-002).")
  @ApiProblem403("Role tidak berwenang (RBAC).")
  @ApiProblem404("Model tidak ditemukan (AI-004).")
  @ApiProblem409("Versi bentrok (AI-003) / sudah dipakai pemakaian (AI-014).")
  async remove(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(modelAiHapusSchema, body);
    return { data: await this.svc.hapus(id, dto, mutationCtx(user, req)) };
  }

  /** POST harga — append baris historis (harga lama tidak pernah di-UPDATE). */
  @Post("harga")
  @ApiZodBody(
    hargaAiBuatSchema,
    "INSERT baris harga baru — unik (idAiModel, mulaiBerlaku) → 409 AI-001; harga lama historis, perubahan harga = baris mulaiBerlaku baru.",
  )
  @ApiZodOk({
    data: hargaAiViewSchema,
    status: 201,
    description: "Baris harga dibuat (audit STD-01; join model kode+nama).",
  })
  @ApiAuthProblems()
  @ApiProblem400("Payload tidak valid (AI-002).")
  @ApiProblem404("Model tidak ditemukan (AI-004).")
  @ApiProblem409("Harga tanggal berlaku itu sudah ada — tidak pernah ditimpa (AI-001).")
  async createHarga(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(hargaAiBuatSchema, body);
    return { data: await this.svc.buatHarga(dto, mutationCtx(user, req)) };
  }
}
