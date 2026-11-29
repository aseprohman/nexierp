/**
 * Controller Picking (patch 04 — A-02/D-25).
 *
 * GET  /inventory/operasi/picking                       — Page<PickingLangkahView> (agregat terbuka)
 * GET  /inventory/operasi/picking/:nomorDokumen         — detail baris gerakan (GerakanStokView[])
 * POST /inventory/operasi/picking/:nomorDokumen/langkah — majukan tahap (satu UoW + audit)
 */
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import { JwtAuthGuard, type RequestLike } from "@/core/auth";
import { CurrentUser, PermissionsGuard, type AuthenticatedUser } from "@/core/rbac";
import {
  ApiAuthProblems,
  ApiFilterQuery,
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
  gerakanStokViewSchema,
  pickingLangkahViewSchema,
} from "@nexierp/schemas";

import { PickingService } from "@/modules/inv/services/operasi/picking.service";
import { langkahBodySchema } from "@/modules/inv/types/picking-types";
import { mutationCtx } from "@/modules/inv/shared/inv.views";

@ApiTags("inventory")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("inventory/operasi/picking")
export class PickingController {
  constructor(private readonly picking: PickingService) {}

  /** Daftar picking — agregat GROUP BY nomor_dokumen pada gerakan terbuka. */
  @Get()
  @ApiPageQueries()
  @ApiFilterQuery("jenis", "PENERIMAAN / PENGIRIMAN / TRANSFER_INTERNAL / PRODUKSI / SCRAP / PENYESUAIAN.")
  @ApiFilterQuery("idGudang", "Id gudang (sumber ATAU tujuan).")
  @ApiFilterQuery("onlyTahapBelumAkhir", "1 — hanya picking yang belum di langkah akhir.")
  @ApiQueryString("search", "Cari nomor dokumen.")
  @ApiZodOk({ data: z.array(pickingLangkahViewSchema), meta: true, description: "Halaman picking agregat (status dominan + tahap aktif)." })
  @ApiAuthProblems()
  @ApiProblem400()
  async list(@Query() query: unknown) {
    return await this.picking.list(query);
  }

  /** Detail picking — baris gerakan satu nomor. */
  @Get(":nomorDokumen")
  @ApiZodOk({ data: z.array(gerakanStokViewSchema), description: "Baris gerakan picking." })
  @ApiAuthProblems()
  @ApiProblem404("Picking tidak ditemukan (INV-018).")
  async get(@Param("nomorDokumen") nomorDokumen: string) {
    return { data: await this.picking.get(nomorDokumen) };
  }

  /** Majukan tahap — semua baris nomor ikut naik (satu UoW + audit). */
  @Post(":nomorDokumen/langkah")
  @HttpCode(HttpStatus.OK)
  @ApiZodBody(langkahBodySchema)
  @ApiZodOk({ data: pickingLangkahViewSchema, description: "Tahap dimajukan (langkah+1)." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Picking tidak ditemukan (INV-018).")
  @ApiProblem409("Sudah final (INV-012) / sudah langkah akhir (INV-019) / jenis operasi tak dikenal (INV-020).")
  async majukanLangkah(
    @Param("nomorDokumen") nomorDokumen: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    await parseWith(langkahBodySchema, body);
    const data = await this.picking.majukanLangkah(nomorDokumen, mutationCtx(user, req));
    return { data };
  }
}
