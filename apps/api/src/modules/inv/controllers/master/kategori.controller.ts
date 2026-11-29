/**
 * Controller Kategori Produk — TIPIS: parse (zod kernel) → service → envelope.
 *
 * GET    /inventory/master/kategori          — Page<KategoriProdukView>
 * POST   /inventory/master/kategori          — buat (kategoriProdukCreateSchema)
 * GET    /inventory/master/kategori/:id      — detail
 * PATCH  /inventory/master/kategori/:id      — ubah (409 INV-017/INV-011)
 * DELETE /inventory/master/kategori/:id      — hapus lunak (409 INV-002)
 *
 * Penegakan permission = ROUTE-CENTRIC (PermissionsGuard v2 via core_routes) —
 * TANPA @RequirePermission, ikuti konvensi repo.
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
  parseWith,
} from "@/core/common";
import {
  kategoriProdukCreateSchema,
  kategoriProdukUpdateSchema,
  kategoriProdukViewSchema,
} from "@nexierp/schemas";

import { mutationCtx } from "@/modules/inv/shared/inv.views";
import { KategoriService } from "@/modules/inv/services/master/kategori.service";

@ApiTags("inventory")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("inventory/master/kategori")
export class KategoriController {
  constructor(private readonly kategori: KategoriService) {}

  /** Daftar kategori — pagination + filter[status] + search nama. */
  @Get()
  @ApiPageQueries()
  @ApiFilterQuery("status", "AKTIF / NONAKTIF.")
  @ApiQueryString("search", "Cari nama kategori (ILIKE).")
  @ApiZodOk({
    data: z.array(kategoriProdukViewSchema),
    meta: true,
    description: "Halaman kategori produk.",
  })
  @ApiAuthProblems()
  @ApiProblem400()
  async list(@Query() query: unknown) {
    return await this.kategori.list(query);
  }

  /** Buat kategori baru. */
  @Post()
  @ApiZodBody(kategoriProdukCreateSchema)
  @ApiZodOk({
    data: kategoriProdukViewSchema,
    status: 201,
    description: "Kategori dibuat.",
  })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem409("Nama kategori duplikat / induk tidak ditemukan.")
  async create(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(kategoriProdukCreateSchema, body);
    const data = await this.kategori.create(dto, mutationCtx(user, req));
    return { data };
  }

  /** Detail kategori. */
  @Get(":id")
  @ApiIdParam()
  @ApiZodOk({ data: kategoriProdukViewSchema, description: "Detail kategori." })
  @ApiAuthProblems()
  @ApiProblem404("Kategori tidak ditemukan (INV-018).")
  async get(@Param("id") id: string) {
    return { data: await this.kategori.get(id) };
  }

  /** Ubah kategori — wajib `version` (If-Match). */
  @Patch(":id")
  @ApiIdParam()
  @ApiZodBody(kategoriProdukUpdateSchema)
  @ApiZodOk({ data: kategoriProdukViewSchema, description: "Kategori diubah." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Kategori tidak ditemukan (INV-018).")
  @ApiProblem409("Versi bentrok (INV-017) / kategori sudah bermutasi (INV-011).")
  async update(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(kategoriProdukUpdateSchema, body);
    const data = await this.kategori.update(id, dto, mutationCtx(user, req));
    return { data };
  }

  /** Hapus lunak — diblokir bila punya anak/produk (INV-002). */
  @Delete(":id")
  @ApiIdParam()
  @ApiZodOk({ data: z.object({ ok: z.literal(true) }), description: "Kategori dihapus lunak." })
  @ApiAuthProblems()
  @ApiProblem404("Kategori tidak ditemukan (INV-018).")
  @ApiProblem409("Masih dipakai anak/produk (INV-002).")
  async remove(
    @Param("id") id: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    return { data: await this.kategori.remove(id, mutationCtx(user, req)) };
  }
}
