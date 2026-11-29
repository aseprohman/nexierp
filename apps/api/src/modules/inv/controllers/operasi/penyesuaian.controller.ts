/**
 * Controller Penyesuaian Stok & Cycle Count (INV-F08/F12).
 *
 * GET   /inventory/operasi/penyesuaian                    — Page<PenyesuaianView>
 * POST  /inventory/operasi/penyesuaian                    — draft (header+items satu UoW)
 * GET   /inventory/operasi/penyesuaian/barcode/:kode      — resolver scanner D-37 (PRODUK/LOT/KEMASAN)
 * GET   /inventory/operasi/penyesuaian/:id                — detail (items lengkap)
 * PATCH /inventory/operasi/penyesuaian/:id                — ubah draft (items REPLACE)
 * POST  /inventory/operasi/penyesuaian/:id/ajukan         — ambang CFG-INV-08/09
 * POST  /inventory/operasi/penyesuaian/:id/keputusan      — SETUJUI/TOLAK (SoD INV-004)
 * POST  /inventory/operasi/penyesuaian/:id/batal          — draft/pengajuan + alasan
 */
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, Req, UseGuards } from "@nestjs/common";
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
  barcodeResolveViewSchema,
  penyesuaianAjukanSchema,
  penyesuaianBatalSchema,
  penyesuaianCreateSchema,
  penyesuaianKeputusanSchema,
  penyesuaianUpdateSchema,
  penyesuaianViewSchema,
} from "@nexierp/schemas";

import { mutationCtx } from "@/modules/inv/shared/inv.views";
import { PenyesuaianService } from "@/modules/inv/services/operasi/penyesuaian.service";

@ApiTags("inventory")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("inventory/operasi/penyesuaian")
export class PenyesuaianController {
  constructor(private readonly penyesuaian: PenyesuaianService) {}

  @Get()
  @ApiPageQueries()
  @ApiFilterQuery("status", "DRAFT / MENUNGGU_PERSETUJUAN / DISETUJUI / DITOLAK / DIBATALKAN.")
  @ApiFilterQuery("jenis", "PENYESUAIAN / CYCLE_COUNT / SCRAP.")
  @ApiQueryString("search", "Cari kode penyesuaian.")
  @ApiZodOk({ data: z.array(penyesuaianViewSchema), meta: true, description: "Halaman penyesuaian (header+items)." })
  @ApiAuthProblems()
  @ApiProblem400()
  async list(@Query() query: unknown) {
    return await this.penyesuaian.list(query);
  }

  /** Buat draft penyesuaian — header + items SATU transaksi. */
  @Post()
  @ApiZodBody(penyesuaianCreateSchema)
  @ApiZodOk({ data: penyesuaianViewSchema, status: 201, description: "Draft penyesuaian dibuat." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Gudang/produk tidak ditemukan (INV-018).")
  async create(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(penyesuaianCreateSchema, body);
    return { data: await this.penyesuaian.create(dto, mutationCtx(user, req)) };
  }

  /** Scanner barcode terpadu (D-37) — WAJIB sebelum route :id agar tak tertelan. */
  @Get("barcode/:kode")
  @ApiZodOk({ data: barcodeResolveViewSchema, description: "Resolve barcode → PRODUK / LOT / KEMASAN." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Barcode tidak dikenali (INV-015).")
  async barcode(@Param("kode") kode: string) {
    return { data: await this.penyesuaian.resolveBarcode(kode) };
  }

  @Get(":id")
  @ApiIdParam()
  @ApiZodOk({ data: penyesuaianViewSchema, description: "Detail penyesuaian (items lengkap)." })
  @ApiAuthProblems()
  @ApiProblem404("Penyesuaian tidak ditemukan (INV-018).")
  async get(@Param("id") id: string) {
    return { data: await this.penyesuaian.get(id) };
  }

  /** Ubah draft — items REPLACE penuh; wajib version. */
  @Patch(":id")
  @ApiIdParam()
  @ApiZodBody(penyesuaianUpdateSchema)
  @ApiZodOk({ data: penyesuaianViewSchema, description: "Draft diubah." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Penyesuaian tidak ditemukan (INV-018).")
  @ApiProblem409("Bukan DRAFT (INV-012) / versi bentrok (INV-017).")
  async update(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(penyesuaianUpdateSchema, body);
    return { data: await this.penyesuaian.update(id, dto, mutationCtx(user, req)) };
  }

  /** Ajukan — MENUNGGU_PERSETUJUAN bila lewati ambang; di bawah → auto approve. */
  @Post(":id/ajukan")
  @HttpCode(HttpStatus.OK)
  @ApiIdParam()
  @ApiZodBody(penyesuaianAjukanSchema)
  @ApiZodOk({ data: penyesuaianViewSchema, description: "Status pengajuan terbaru." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Penyesuaian tidak ditemukan (INV-018).")
  @ApiProblem409("Bukan DRAFT (INV-012) / versi bentrok (INV-017).")
  async ajukan(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(penyesuaianAjukanSchema, body);
    return { data: await this.penyesuaian.ajukan(id, dto, mutationCtx(user, req)) };
  }

  /** Keputusan auditor — SoD penyusun ≠ penyetuju (409 INV-004). */
  @Post(":id/keputusan")
  @HttpCode(HttpStatus.OK)
  @ApiIdParam()
  @ApiZodBody(penyesuaianKeputusanSchema)
  @ApiZodOk({ data: penyesuaianViewSchema, description: "Keputusan tersimpan (+gerakan bila SETUJUI)." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Penyesuaian tidak ditemukan (INV-018).")
  @ApiProblem409("SoD dilanggar (INV-004) / status bukan MENUNGGU_PERSETUJUAN (INV-012).")
  async keputusan(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(penyesuaianKeputusanSchema, body);
    return { data: await this.penyesuaian.keputusan(id, dto, mutationCtx(user, req)) };
  }

  /** Batal draft/pengajuan — alasan wajib. */
  @Post(":id/batal")
  @HttpCode(HttpStatus.OK)
  @ApiIdParam()
  @ApiZodBody(penyesuaianBatalSchema)
  @ApiZodOk({ data: penyesuaianViewSchema, description: "Penyesuaian dibatalkan." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Penyesuaian tidak ditemukan (INV-018).")
  @ApiProblem409("Status final (INV-012).")
  async batal(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(penyesuaianBatalSchema, body);
    return { data: await this.penyesuaian.batal(id, dto, mutationCtx(user, req)) };
  }
}
