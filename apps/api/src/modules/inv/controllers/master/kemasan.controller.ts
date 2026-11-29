/**
 * Controller Kemasan (patch 04 — P1 #10).
 *
 * GET    /inventory/master/kemasan              — Page<KemasanView>
 * POST   /inventory/master/kemasan              — buat (kemasanCreateSchema)
 * GET    /inventory/master/kemasan/lookup       — scanner barcode → {kemasan, produk, qtyIsi}
 * GET    /inventory/master/kemasan/:id          — detail
 * PATCH  /inventory/master/kemasan/:id          — ubah (409 INV-017)
 * DELETE /inventory/master/kemasan/:id          — hapus lunak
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
  ApiProblem400,
  ApiProblem404,
  ApiProblem409,
  ApiQueryString,
  ApiZodBody,
  ApiZodOk,
  DomainError,
  parseWith,
} from "@/core/common";
import { kemasanCreateSchema, kemasanUpdateSchema, kemasanViewSchema } from "@nexierp/schemas";

import { mutationCtx } from "@/modules/inv/shared/inv.views";
import { kemasanLookupViewSchema } from "@/modules/inv/types/kemasan-types";
import { KemasanService } from "@/modules/inv/services/master/kemasan.service";

@ApiTags("inventory")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("inventory/master/kemasan")
export class KemasanController {
  constructor(private readonly kemasan: KemasanService) {}

  /** Daftar kemasan — pagination + filter. */
  @Get()
  @ApiPageQueries()
  @ApiFilterQuery("idProduk", "Id produk.")
  @ApiFilterQuery("status", "AKTIF / NONAKTIF.")
  @ApiQueryString("search", "Cari kode/nama/barcode kemasan (ILIKE).")
  @ApiZodOk({ data: z.array(kemasanViewSchema), meta: true, description: "Halaman kemasan." })
  @ApiAuthProblems()
  @ApiProblem400()
  async list(@Query() query: unknown) {
    return await this.kemasan.list(query);
  }

  /** Lookup barcode (scanner) — WAJIB sebelum route :id agar tidak tertelan param. */
  @Get("lookup")
  @ApiQueryString("barcode", "Barcode kemasan (WAJIB).")
  @ApiZodOk({ data: kemasanLookupViewSchema, description: "Kemasan + produk ringkas + qty isi." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Barcode tidak cocok (INV-015).")
  async lookup(@Query("barcode") barcode: string) {
    if (!barcode || barcode.trim() === "") {
      throw DomainError.validation([
        { field: "barcode", message: "Parameter barcode wajib." },
      ]);
    }
    return { data: await this.kemasan.lookup(barcode.trim()) };
  }

  /** Buat kemasan baru. */
  @Post()
  @ApiZodBody(kemasanCreateSchema)
  @ApiZodOk({ data: kemasanViewSchema, status: 201, description: "Kemasan dibuat." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Produk/unit tidak ditemukan (INV-018).")
  @ApiProblem409("Kode/barcode duplikat.")
  async create(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(kemasanCreateSchema, body);
    const data = await this.kemasan.create(dto, mutationCtx(user, req));
    return { data };
  }

  /** Detail kemasan. */
  @Get(":id")
  @ApiIdParam()
  @ApiZodOk({ data: kemasanViewSchema, description: "Detail kemasan." })
  @ApiAuthProblems()
  @ApiProblem404("Kemasan tidak ditemukan (INV-018).")
  async get(@Param("id") id: string) {
    return { data: await this.kemasan.get(id) };
  }

  /** Ubah kemasan — wajib `version` (If-Match). */
  @Patch(":id")
  @ApiIdParam()
  @ApiZodBody(kemasanUpdateSchema)
  @ApiZodOk({ data: kemasanViewSchema, description: "Kemasan diubah." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Kemasan tidak ditemukan (INV-018).")
  @ApiProblem409("Versi bentrok (INV-017) / kode/barcode duplikat.")
  async update(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(kemasanUpdateSchema, body);
    const data = await this.kemasan.update(id, dto, mutationCtx(user, req));
    return { data };
  }

  /** Hapus lunak. */
  @Delete(":id")
  @ApiIdParam()
  @ApiZodOk({ data: z.object({ ok: z.literal(true) }), description: "Kemasan dihapus lunak." })
  @ApiAuthProblems()
  @ApiProblem404("Kemasan tidak ditemukan (INV-018).")
  async remove(
    @Param("id") id: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    return { data: await this.kemasan.remove(id, mutationCtx(user, req)) };
  }
}
