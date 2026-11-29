/**
 * Controller Jadwal Hitung (patch 04 — P1 #7).
 *
 * GET    /inventory/operasi/jadwal-hitung            — Page<JadwalHitungView>
 * POST   /inventory/operasi/jadwal-hitung            — buat (jadwalHitungCreateSchema)
 * GET    /inventory/operasi/jadwal-hitung/:id        — detail
 * PATCH  /inventory/operasi/jadwal-hitung/:id        — ubah (409 INV-017)
 * DELETE /inventory/operasi/jadwal-hitung/:id        — hapus lunak
 * POST   /inventory/operasi/jadwal-hitung/:id/generate — draft CYCLE_COUNT bila jatuh tempo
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
  jadwalHitungCreateSchema,
  jadwalHitungUpdateSchema,
  jadwalHitungViewSchema,
  penyesuaianViewSchema,
} from "@nexierp/schemas";

import { mutationCtx } from "@/modules/inv/shared/inv.views";
import { generateBodySchema } from "@/modules/inv/types/jadwal-hitung-types";
import { JadwalHitungService } from "@/modules/inv/services/operasi/jadwal-hitung.service";

@ApiTags("inventory")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("inventory/operasi/jadwal-hitung")
export class JadwalHitungController {
  constructor(private readonly jadwal: JadwalHitungService) {}

  /** Daftar jadwal cycle count. */
  @Get()
  @ApiPageQueries()
  @ApiFilterQuery("idGudang", "Id gudang.")
  @ApiFilterQuery("aktif", "1/0 — filter jadwal aktif.")
  @ApiQueryString("search", "Cari kode/nama jadwal (ILIKE).")
  @ApiZodOk({ data: z.array(jadwalHitungViewSchema), meta: true, description: "Halaman jadwal hitung." })
  @ApiAuthProblems()
  @ApiProblem400()
  async list(@Query() query: unknown) {
    return await this.jadwal.list(query);
  }

  /** Buat jadwal baru. */
  @Post()
  @ApiZodBody(jadwalHitungCreateSchema)
  @ApiZodOk({ data: jadwalHitungViewSchema, status: 201, description: "Jadwal dibuat." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Gudang/lokasi tidak ditemukan (INV-018).")
  @ApiProblem409("Kode duplikat.")
  async create(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(jadwalHitungCreateSchema, body);
    const data = await this.jadwal.create(dto, mutationCtx(user, req));
    return { data };
  }

  /** Detail jadwal. */
  @Get(":id")
  @ApiIdParam()
  @ApiZodOk({ data: jadwalHitungViewSchema, description: "Detail jadwal." })
  @ApiAuthProblems()
  @ApiProblem404("Jadwal tidak ditemukan (INV-018).")
  async get(@Param("id") id: string) {
    return { data: await this.jadwal.get(id) };
  }

  /** Ubah jadwal — wajib `version` (If-Match). */
  @Patch(":id")
  @ApiIdParam()
  @ApiZodBody(jadwalHitungUpdateSchema)
  @ApiZodOk({ data: jadwalHitungViewSchema, description: "Jadwal diubah." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Jadwal tidak ditemukan (INV-018).")
  @ApiProblem409("Versi bentrok (INV-017) / kode duplikat.")
  async update(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(jadwalHitungUpdateSchema, body);
    const data = await this.jadwal.update(id, dto, mutationCtx(user, req));
    return { data };
  }

  /** Hapus lunak. */
  @Delete(":id")
  @ApiIdParam()
  @ApiZodOk({ data: z.object({ ok: z.literal(true) }), description: "Jadwal dihapus lunak." })
  @ApiAuthProblems()
  @ApiProblem404("Jadwal tidak ditemukan (INV-018).")
  async remove(
    @Param("id") id: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    return { data: await this.jadwal.remove(id, mutationCtx(user, req)) };
  }

  /** Generate draft CYCLE_COUNT bila jatuh tempo — return PenyesuaianView. */
  @Post(":id/generate")
  @HttpCode(HttpStatus.OK)
  @ApiIdParam()
  @ApiZodBody(generateBodySchema)
  @ApiZodOk({ data: penyesuaianViewSchema, description: "Draft penyesuaian CYCLE_COUNT dibuat (satu UoW)." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Jadwal tidak ditemukan (INV-018).")
  @ApiProblem409("Belum jatuh tempo / nonaktif / lingkup kosong (INV-020).")
  async generate(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    await parseWith(generateBodySchema, body);
    const { data } = await this.jadwal.generate(id, mutationCtx(user, req));
    return { data };
  }
}
