/**
 * Controller Dokumen Mutasi Barang (patch 07, D-45) — pola penyesuaian stok
 * (route-centric guard).
 *
 * GET    /inventory/operasi/mutasi                — Page<MutasiDokumenView>
 * POST   /inventory/operasi/mutasi                — draft (header+items satu UoW)
 * GET    /inventory/operasi/mutasi/gr-eligible    — daftar GR PUR eligible (patch 59)
 * POST   /inventory/operasi/mutasi/dari-gr        — generate mutasi dari GR (patch 59)
 * GET    /inventory/operasi/mutasi/:id            — detail (items lengkap)
 * PATCH  /inventory/operasi/mutasi/:id            — ubah draft (items REPLACE)
 * POST   /inventory/operasi/mutasi/:id/ajukan     — CFG-INV-14 / langsung posting
 * POST   /inventory/operasi/mutasi/:id/keputusan  — SETUJUI/TOLAK (SoD INV-004)
 * POST   /inventory/operasi/mutasi/:id/batal      — draft/pengajuan + alasan
 * DELETE /inventory/operasi/mutasi/:id            — hapus draft lunak
 *
 * Semua jalur ter-scope DATA-SCOPE dinamis dimensi 'storages' (core_scope_*,
 * evaluator core/rbac — lihat mutasi.service.ts): baca di luar cakupan → 404;
 * susun lokasi di luar cakupan → 409 INV-021.
 */
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import { JwtAuthGuard, type RequestLike } from "@/core/auth";
import { CurrentUser, PermissionsGuard, type AuthenticatedUser } from "@/core/rbac";
import {
  ApiAuthProblems,
  ApiFilterQuery,
  ApiIdParam,
  ApiPageQueries,
  ApiProblem400,
  ApiProblem404,
  ApiProblem409,
  ApiQueryString,
  ApiZodBody,
  ApiZodOk,
  parseWith,
} from "@/core/common";
import {
  grEligibleViewSchema,
  mutasiAjukanSchema,
  mutasiBatalSchema,
  mutasiDariGrSchema,
  mutasiDokumenCreateSchema,
  mutasiDokumenUpdateSchema,
  mutasiDokumenViewSchema,
  mutasiKeputusanSchema,
} from "@nexierp/schemas";

import { mutationCtx } from "@/modules/inv/shared/inv.views";
import { MutasiService } from "@/modules/inv/services/operasi/mutasi.service";

@ApiTags("inventory")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("inventory/operasi/mutasi")
export class MutasiController {
  constructor(private readonly mutasi: MutasiService) {}

  @Get()
  @ApiPageQueries()
  @ApiFilterQuery("status", "DRAFT / MENUNGGU_PERSETUJUAN / DISETUJUI / DITOLAK / DIBATALKAN / SELESAI.")
  @ApiFilterQuery("jenis", "PENERIMAAN / PENGIRIMAN / TRANSFER_INTERNAL (multi: koma-terpisah, mis. PENERIMAAN,PENGIRIMAN).")
  @ApiQueryString("search", "Cari kode dokumen mutasi.")
  @ApiZodOk({ data: z.array(mutasiDokumenViewSchema), meta: true, description: "Halaman dokumen mutasi (header+items) — ter-scope dimensi 'storages'." })
  @ApiAuthProblems()
  @ApiProblem400()
  async list(
    @Query() query: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
  ) {
    return await this.mutasi.list(query, user);
  }

  @Post()
  @ApiZodBody(mutasiDokumenCreateSchema)
  @ApiZodOk({ data: mutasiDokumenViewSchema, status: 201, description: "Dokumen DRAFT dibuat." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem409("Lokasi sumber/tujuan di luar cakupan data-scope (INV-021).")
  async create(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(mutasiDokumenCreateSchema, body);
    return { data: await this.mutasi.create(dto, mutationCtx(user, req)) };
  }

  /**
   * Patch 59 — daftar GR PUR eligible untuk generate mutasi penerimaan
   * (arah TERIMA jalur aktif GR→mutasi): status DITERIMA, belum dimutasi
   * (1 GR = 1 mutasi), minimal 1 baris non-TOLAK. Deklarasi SEBELUM
   * `:id` agar "gr-eligible" tidak tertelan param path.
   */
  @Get("gr-eligible")
  @ApiZodOk({ data: z.array(grEligibleViewSchema), description: "Daftar GR DITERIMA eligible — belum dimutasi, ada baris non-TOLAK." })
  @ApiAuthProblems()
  @ApiProblem400()
  async grEligible() {
    return { data: await this.mutasi.grEligible() };
  }

  /**
   * Patch 59 — generate dokumen mutasi PENERIMAAN dari GR PUR: konversi
   * satuan PUR-BR16 dieksekusi INV (409 INV-016), baris TOLAK tidak
   * dimutasi, 1 GR = 1 mutasi (409 INV-022), lokasi internal gudang GR
   * (400 INV-021 bila tidak ketemu — pilih manual).
   */
  @Post("dari-gr")
  @ApiZodBody(mutasiDariGrSchema)
  @ApiZodOk({ data: mutasiDokumenViewSchema, status: 201, description: "Dokumen mutasi DRAFT di-generate dari GR (items = baris GR non-TOLAK, qty dasar)." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem409("GR bukan DITERIMA / sudah dimutasi / semua baris TOLAK (INV-022); konversi satuan tidak terdaftar (INV-016); lokasi di luar cakupan data-scope (INV-021).")
  async dariGr(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(mutasiDariGrSchema, body);
    return { data: await this.mutasi.dariGr(dto, mutationCtx(user, req)) };
  }

  @Get(":id")
  @ApiIdParam()
  @ApiZodOk({ data: mutasiDokumenViewSchema, description: "Detail dokumen mutasi (items lengkap) — di luar cakupan = 404." })
  @ApiAuthProblems()
  @ApiProblem404("Dokumen tidak ditemukan (INV-018) / di luar cakupan data-scope Anda.")
  async get(@Param("id") id: string, @CurrentUser() user: AuthenticatedUser | undefined) {
    return { data: await this.mutasi.get(id, user) };
  }

  @Patch(":id")
  @ApiIdParam()
  @ApiZodBody(mutasiDokumenUpdateSchema)
  @ApiZodOk({ data: mutasiDokumenViewSchema, description: "Draft diubah (items REPLACE)." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Dokumen tidak ditemukan (INV-018) / di luar cakupan data-scope Anda.")
  @ApiProblem409("Versi bentrok (INV-017) / bukan DRAFT (INV-012) / lokasi final di luar cakupan (INV-021).")
  async update(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(mutasiDokumenUpdateSchema, body);
    return { data: await this.mutasi.update(id, dto, mutationCtx(user, req)) };
  }

  /** Ajukan — CFG-INV-14 WAJIB_APPROVAL → MENUNGGU; default → DISETUJUI + posting. */
  @Post(":id/ajukan")
  @HttpCode(HttpStatus.OK)
  @ApiIdParam()
  @ApiZodBody(mutasiAjukanSchema)
  @ApiZodOk({ data: mutasiDokumenViewSchema, description: "Dokumen diajukan (+posting bila tanpa approval)." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Dokumen tidak ditemukan (INV-018) / di luar cakupan data-scope Anda.")
  @ApiProblem409("Versi bentrok (INV-017) / bukan DRAFT (INV-012).")
  async ajukan(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(mutasiAjukanSchema, body);
    return { data: await this.mutasi.ajukan(id, dto, mutationCtx(user, req)) };
  }

  /** Keputusan approval — SoD penyusun ≠ penyetuju (409 INV-004). */
  @Post(":id/keputusan")
  @HttpCode(HttpStatus.OK)
  @ApiIdParam()
  @ApiZodBody(mutasiKeputusanSchema)
  @ApiZodOk({ data: mutasiDokumenViewSchema, description: "SETUJUI → DISETUJUI + posting; TOLAK → DITOLAK." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Dokumen tidak ditemukan (INV-018) / di luar cakupan data-scope Anda.")
  @ApiProblem409("Bukan MENUNGGU (INV-012) / SoD (INV-004).")
  async keputusan(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(mutasiKeputusanSchema, body);
    return { data: await this.mutasi.keputusan(id, dto, mutationCtx(user, req)) };
  }

  /** Batal draft/pengajuan — alasan wajib. */
  @Post(":id/batal")
  @HttpCode(HttpStatus.OK)
  @ApiIdParam()
  @ApiZodBody(mutasiBatalSchema)
  @ApiZodOk({ data: mutasiDokumenViewSchema, description: "Dokumen dibatalkan." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Dokumen tidak ditemukan (INV-018) / di luar cakupan data-scope Anda.")
  @ApiProblem409("Bukan DRAFT/MENUNGGU (INV-012).")
  async batal(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(mutasiBatalSchema, body);
    return { data: await this.mutasi.batal(id, dto, mutationCtx(user, req)) };
  }

  /** Hapus draft lunak. */
  @Delete(":id")
  @ApiIdParam()
  @ApiZodOk({ data: z.object({ ok: z.literal(true) }), description: "Draf dihapus lunak." })
  @ApiAuthProblems()
  @ApiProblem404("Dokumen tidak ditemukan (INV-018) / di luar cakupan data-scope Anda.")
  @ApiProblem409("Bukan DRAFT (INV-012).")
  async remove(
    @Param("id") id: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    return { data: await this.mutasi.remove(id, mutationCtx(user, req)) };
  }
}
