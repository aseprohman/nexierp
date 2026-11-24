/**
 * Controller KERANJANG modul ECOM (F03/F04/F13) → /ecom/keranjang — portal
 * MEMBER (JWT core) & TAMU (header x-device-key; CFG-ECOM-01 = TAMU): guard
 * OPSIONAL `PortalAuthGuard` (JWT sah → req.user; tanpa JWT → tamu via
 * header, ditolak berkode bila CFG-ECOM-01 = WAJIB_AKUN).
 *
 * GET    /ecom/keranjang            — keranjang aktif milik pembeli (null bila kosong)
 * POST   /ecom/keranjang/item       — tambah (merge qty katalog+SKU sama; ATP guard ECOM-004)
 * PATCH  /ecom/keranjang/item/:id   — ubah qty (0 = hapus)
 * DELETE /ecom/keranjang/item/:id   — hapus item
 * DELETE /ecom/keranjang            — kosongkan
 * PUT    /ecom/keranjang/kupon      — pasang kupon (validasi ECOM-007 server)
 * DELETE /ecom/keranjang/kupon      — lepas kupon
 * POST   /ecom/keranjang/klaim      — klaim tamu → member (JWT wajib; BR16 idempoten)
 */
import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Put, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import { JwtAuthGuard, type RequestLike } from "@/core/auth";
import { CurrentUser, type AuthenticatedUser } from "@/core/rbac";
import {
  ApiAuthProblems,
  ApiIdParam,
  ApiProblem400,
  ApiProblem401,
  ApiProblem403,
  ApiProblem404,
  ApiProblem409,
  ApiProblem,
  ApiZodBody,
  ApiZodOk,
  parseWith,
} from "@/core/common";
import { ecomKeranjangItemTambahSchema, ecomKeranjangItemUbahSchema, ecomKeranjangKuponSchema, ecomKeranjangViewSchema } from "@nexierp/schemas";

import { PortalAuthGuard } from "@/modules/ecom/shared/portal-guard";
import { KeranjangService } from "@/modules/ecom/services/keranjang.service";

@ApiTags("ecom-keranjang")
@UseGuards(PortalAuthGuard)
@Controller("ecom/keranjang")
export class KeranjangController {
  constructor(private readonly svc: KeranjangService) {}

  @Get()
  @ApiZodOk({
    data: ecomKeranjangViewSchema.nullable(),
    description: "Keranjang AKTIF milik member/perangkat tamu (null bila belum ada; subtotal recompute server ECOM-BR05).",
  })
  @ApiProblem401("Tanpa JWT dan tanpa header x-device-key yang sah.")
  async baca(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    return { data: await this.svc.baca(user, req) };
  }

  @Post("item")
  @ApiZodBody(
    ecomKeranjangItemTambahSchema,
    "Tambah item (slug produk PUBLIK; qty ≥ 1; varianLabel opsional) — merge qty utk katalog+SKU sama (uq hidup); guard ATP cache (ECOM-004).",
  )
  @ApiZodOk({
    data: ecomKeranjangViewSchema,
    description: "Keranjang terkini (harga snapshot cache; recompute total saat checkout — BR05).",
  })
  @ApiProblem400("Body tidak valid.")
  @ApiProblem403("Member diblokir (ECOM-018) / checkout tamu nonaktif (CFG-ECOM-01).")
  @ApiProblem404("Produk tidak PUBLIK (ECOM-005/BR06).")
  @ApiProblem(422, "Stok tidak cukup (ECOM-004).")
  async tambahItem(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(ecomKeranjangItemTambahSchema, body);
    return { data: await this.svc.tambahItem(dto, user, req) };
  }

  @Patch("item/:id")
  @ApiIdParam()
  @ApiZodBody(ecomKeranjangItemUbahSchema, "Ubah qty (0 = hapus baris).")
  @ApiZodOk({ data: ecomKeranjangViewSchema, description: "Keranjang terkini." })
  @ApiProblem400("Body tidak valid.")
  @ApiProblem404("Item bukan milik keranjang aktif (ECOM-003/BR03).")
  @ApiProblem(422, "Stok tidak cukup (ECOM-004).")
  async ubahItem(
    @Param("id", ParseIntPipe) id: number,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(ecomKeranjangItemUbahSchema, body);
    return { data: await this.svc.ubahItem(id, dto.qty, user, req) };
  }

  @Delete("item/:id")
  @ApiIdParam()
  @ApiZodOk({ data: ecomKeranjangViewSchema, description: "Hapus item (soft-delete)." })
  @ApiProblem404("Item tidak ditemukan (ECOM-003).")
  async hapusItem(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    return { data: await this.svc.hapusItem(id, user, req) };
  }

  @Delete()
  @ApiZodOk({ data: ecomKeranjangViewSchema, description: "Kosongkan keranjang (kupon ikut lepas)." })
  async kosongkan(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    return { data: await this.svc.kosongkan(user, req) };
  }

  @Put("kupon")
  @ApiZodBody(ecomKeranjangKuponSchema, "Pasang kupon (validasi server ECOM-007: status/periode/kuota/syarat minimum/kupon personal/produk terikat).")
  @ApiZodOk({ data: ecomKeranjangViewSchema, description: "Keranjang dengan diskon kupon ter-rekap server (BR05)." })
  @ApiProblem400("Body tidak valid.")
  @ApiProblem(422, "Kupon tidak sah (ECOM-007) — pesan menyebut sebab.")
  async pasangKupon(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(ecomKeranjangKuponSchema, body);
    return { data: await this.svc.pasangKupon(dto.kode, user, req) };
  }

  @Delete("kupon")
  @ApiZodOk({ data: ecomKeranjangViewSchema, description: "Lepas kupon dari keranjang." })
  async lepasKupon(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    return { data: await this.svc.lepasKupon(user, req) };
  }

  @Post("klaim")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiZodOk({
    data: z.object({ klaim: z.literal(true) }),
    description: "Klaim data tamu perangkat (keranjang merge qty, pesanan, wishlist) ke member login — idempoten per perangkat (F13/ECOM-BR16).",
  })
  @ApiAuthProblems()
  @ApiProblem403("Member diblokir (ECOM-018).")
  async klaim(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestLike,
  ) {
    return { data: await this.svc.klaim(user, req) };
  }
}
