/**
 * Controller Produk — kartu induk barang/bahan/jasa + lookup picker (M36).
 *
 * GET    /inventory/master/produk          — Page<ProdukView> (saldoOnHand agregat)
 * POST   /inventory/master/produk          — buat (produkCreateSchema)
 * GET    /inventory/master/produk/lookup   — ProdukLookupView[] (picker, default 20, maks 200)
 * GET    /inventory/master/produk/:id      — detail
 * PATCH  /inventory/master/produk/:id      — ubah (409 INV-017)
 * DELETE /inventory/master/produk/:id      — hapus lunak (409 INV-002)
 *
 * PENTING: handler `lookup` dideklarasikan SEBELUM `:id` agar tidak
 * tertangkap pola param (urutan registrasi route Nest).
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
  produkCreateSchema,
  produkLookupViewSchema,
  produkUpdateSchema,
  produkViewSchema,
} from "@nexierp/schemas";

import { mutationCtx, parseIdParam } from "@/modules/inv/shared/inv.views";
import { ProdukService } from "@/modules/inv/services/master/produk.service";

@ApiTags("inventory")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("inventory/master/produk")
export class ProdukController {
  constructor(private readonly produk: ProdukService) {}

  /** Daftar produk — pagination + filter + search. */
  @Get()
  @ApiPageQueries()
  @ApiFilterQuery("status", "AKTIF / NONAKTIF.")
  @ApiFilterQuery("tipe", "BARANG / JASA / BAHAN.")
  @ApiFilterQuery("idKategori", "Id kategori produk.")
  @ApiQueryString("search", "Cari SKU/nama (ILIKE).")
  @ApiZodOk({ data: z.array(produkViewSchema), meta: true, description: "Halaman produk." })
  @ApiAuthProblems()
  @ApiProblem400()
  async list(@Query() query: unknown) {
    return await this.produk.list(query);
  }

  /** Buat produk baru (SKU unik). */
  @Post()
  @ApiZodBody(produkCreateSchema)
  @ApiZodOk({ data: produkViewSchema, status: 201, description: "Produk dibuat." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem409("SKU/barcode duplikat / kategori-unit tidak ditemukan.")
  async create(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(produkCreateSchema, body);
    return { data: await this.produk.create(dto, mutationCtx(user, req)) };
  }

  /** Lookup ringkas picker (M36) — cari kode/nama/barcode; default 20, maks 200. */
  @Get("lookup")
  @ApiQueryString("search", "Cari SKU/nama/barcode (ILIKE).")
  @ApiQueryString("barcode", "Scan barcode eksak (menang atas search).")
  @ApiQueryString("limit", "Jumlah maksimum baris (1-200, default 20).")
  @ApiQueryString("kategori", "Id inv_kategori_produk (opsional — filter kategori; kosong = tanpa filter).")
  @ApiZodOk({
    data: z.array(produkLookupViewSchema),
    description: "Lookup produk utk picker dokumen (default 20, maks 200).",
  })
  @ApiAuthProblems()
  @ApiProblem400()
  async lookup(
    @Query("search") search?: string,
    @Query("barcode") barcode?: string,
    @Query("limit") limit?: string,
    @Query("kategori") kategori?: string,
  ) {
    const n = limit != null && limit !== "" ? Number(limit) : undefined;
    // Additive (layar kasir POS): filter kategori bila ?kategori= diisi;
    // kosong = perilaku lama tanpa filter.
    const idKategori =
      kategori != null && kategori !== "" ? parseIdParam(kategori, "kategori") : undefined;
    return {
      data: await this.produk.lookup(search, barcode, Number.isFinite(n) ? n : undefined, idKategori),
    };
  }

  /** Detail produk. */
  @Get(":id")
  @ApiIdParam()
  @ApiZodOk({ data: produkViewSchema, description: "Detail produk." })
  @ApiAuthProblems()
  @ApiProblem404("Produk tidak ditemukan (INV-018).")
  async get(@Param("id") id: string) {
    return { data: await this.produk.get(id) };
  }

  /** Ubah produk — SKU tidak diubah; wajib `version`. */
  @Patch(":id")
  @ApiIdParam()
  @ApiZodBody(produkUpdateSchema)
  @ApiZodOk({ data: produkViewSchema, description: "Produk diubah." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Produk tidak ditemukan (INV-018).")
  @ApiProblem409("Versi bentrok (INV-017) / barcode duplikat.")
  async update(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(produkUpdateSchema, body);
    return { data: await this.produk.update(id, dto, mutationCtx(user, req)) };
  }

  /** Hapus lunak — blokir bila pernah dirujuk gerakan/lot (INV-002). */
  @Delete(":id")
  @ApiIdParam()
  @ApiZodOk({ data: z.object({ ok: z.literal(true) }), description: "Produk dihapus lunak." })
  @ApiAuthProblems()
  @ApiProblem404("Produk tidak ditemukan (INV-018).")
  @ApiProblem409("Pernah dirujuk gerakan/lot (INV-002).")
  async remove(
    @Param("id") id: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    return { data: await this.produk.remove(id, mutationCtx(user, req)) };
  }
}
