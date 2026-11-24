/**
 * Controller Saldo Stok & ATP (READMODEL).
 *
 * GET  /inventory/stok/saldo            — Page<SaldoStokView> (filter)
 * POST /inventory/stok/saldo/recompute  — full rebuild TRUNCATE+INSERT
 *                                         (READMODEL inv_saldo_stok —
 *                                         pengecualian soft-delete terdokumentasi)
 * GET  /inventory/stok/saldo/atp?produkIds=1,2,3 — AtpItemView[] sesuai CFG-INV-13
 */
import { Controller, Get, HttpCode, HttpStatus, Post, Query, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import { JwtAuthGuard, type RequestLike } from "@/core/auth";
import { CurrentUser, PermissionsGuard, type AuthenticatedUser } from "@/core/rbac";
import {
  ApiAuthProblems,
  ApiFilterQuery,
  ApiPageQueries,
  ApiProblem400,
  ApiQueryString,
  ApiZodOk,
} from "@/core/common";
import {
  atpItemViewSchema,
  saldoRecomputeViewSchema,
  saldoStokViewSchema,
} from "@nexierp/schemas";

import { mutationCtx } from "@/modules/inv/shared/inv.views";
import { SaldoService } from "@/modules/inv/services/stok/saldo.service";

@ApiTags("inventory")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("inventory/stok/saldo")
export class SaldoController {
  constructor(private readonly saldo: SaldoService) {}

  @Get()
  @ApiPageQueries()
  @ApiFilterQuery("idLokasi", "Id lokasi stok.")
  @ApiFilterQuery("idProduk", "Id produk.")
  @ApiFilterQuery("idGudang", "Id gudang lokasi.")
  @ApiFilterQuery("onlyBelowMin", "`true` = hanya baris di bawah stok minimum.")
  @ApiZodOk({ data: z.array(saldoStokViewSchema), meta: true, description: "Halaman saldo stok (READMODEL)." })
  @ApiAuthProblems()
  @ApiProblem400()
  async list(@Query() query: unknown) {
    return await this.saldo.list(query);
  }

  /** Recompute penuh — TRUNCATE + rebuild dari gerakan SELESAI (READMODEL). */
  @Post("recompute")
  @HttpCode(HttpStatus.OK)
  @ApiZodOk({
    data: saldoRecomputeViewSchema,
    description: "Hasil rebuild READMODEL (baris dibangun + durasi).",
  })
  @ApiAuthProblems()
  async recompute(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const data = await this.saldo.recompute(mutationCtx(user, req));
    return { data };
  }

  /** Jawaban ATP sesuai CFG-INV-13 — maks 200 produk (INV-BR14). */
  @Get("atp")
  @ApiQueryString("produkIds", "Id produk dipisah koma (maks 200): ?produkIds=1,2,3")
  @ApiZodOk({ data: z.array(atpItemViewSchema), description: "Ketersediaan per produk (M22)." })
  @ApiAuthProblems()
  @ApiProblem400()
  async atp(@Query("produkIds") produkIds?: string) {
    return { data: await this.saldo.atp(produkIds) };
  }
}
