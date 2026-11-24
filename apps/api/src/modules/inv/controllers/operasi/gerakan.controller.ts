/**
 * Controller Gerakan Stok — penerimaan/pengiriman/transfer/scrap manual.
 *
 * GET  /inventory/operasi/gerakan                — Page<GerakanStokView> (filter)
 * POST /inventory/operasi/gerakan                — buat (gerakanCreateSchema; nomor via penomoran)
 * GET  /inventory/operasi/gerakan/:id            — detail
 * POST /inventory/operasi/gerakan/:id/konfirmasi — sebagian/selesai (satu UoW: saldo+audit+outbox)
 * POST /inventory/operasi/gerakan/:id/batal      — alasan wajib (STD-06)
 */
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query, Req, UseGuards } from "@nestjs/common";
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
  gerakanBatalSchema,
  gerakanCreateSchema,
  gerakanKonfirmasiSchema,
  gerakanStokViewSchema,
} from "@nexierp/schemas";

import { GerakanService } from "@/modules/inv/services/operasi/gerakan.service";
import { mutationCtx } from "@/modules/inv/shared/inv.views";

@ApiTags("inventory")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("inventory/operasi/gerakan")
export class GerakanController {
  constructor(private readonly gerakan: GerakanService) {}

  @Get()
  @ApiPageQueries()
  @ApiFilterQuery("jenis", "PENERIMAAN / PENGIRIMAN / TRANSFER_INTERNAL / PRODUKSI / SCRAP / PENYESUAIAN.")
  @ApiFilterQuery("status", "DRAFT / MENUNGGU_STOK / TERJADWAL / SEBAGIAN / SELESAI / BATAL / TERBUKA (pseudo: non-final).")
  @ApiFilterQuery("idProduk", "Id produk.")
  @ApiFilterQuery("idGudang", "Id gudang (sumber ATAU tujuan).")
  @ApiQueryString("search", "Cari nomor dokumen.")
  @ApiZodOk({ data: z.array(gerakanStokViewSchema), meta: true, description: "Halaman gerakan stok." })
  @ApiAuthProblems()
  @ApiProblem400()
  async list(@Query() query: unknown) {
    return await this.gerakan.list(query);
  }

  /** Buat gerakan manual — nomor dibangkitkan server (INV-BR01). */
  @Post()
  @ApiZodBody(gerakanCreateSchema)
  @ApiZodOk({ data: gerakanStokViewSchema, status: 201, description: "Gerakan dibuat (TERJADWAL/MENUNGGU_STOK/DRAFT)." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Produk/lokasi tidak ditemukan (INV-018).")
  @ApiProblem409("Pasangan lokasi tidak sah (INV-003) / saldo kurang.")
  async create(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(gerakanCreateSchema, body);
    const data = await this.gerakan.create(dto, mutationCtx(user, req));
    return { data };
  }

  @Get(":id")
  @ApiIdParam()
  @ApiZodOk({ data: gerakanStokViewSchema, description: "Detail gerakan." })
  @ApiAuthProblems()
  @ApiProblem404("Gerakan tidak ditemukan (INV-018).")
  async get(@Param("id") id: string) {
    return { data: await this.gerakan.get(id) };
  }

  /** Konfirmasi eksekusi — parsial (SEBAGIAN) atau tuntas (SELESAI). */
  @Post(":id/konfirmasi")
  @HttpCode(HttpStatus.OK)
  @ApiIdParam()
  @ApiZodBody(gerakanKonfirmasiSchema)
  @ApiZodOk({ data: gerakanStokViewSchema, description: "Gerakan dikonfirmasi (satu UoW: saldo+audit+outbox)." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Gerakan tidak ditemukan (INV-018).")
  @ApiProblem409("Gerakan final (INV-012) / lot wajib (INV-007) / kedaluwarsa (INV-008) / serial terpakai (INV-009) / saldo kurang (INV-010).")
  async konfirmasi(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(gerakanKonfirmasiSchema, body);
    const data = await this.gerakan.konfirmasi(id, dto, mutationCtx(user, req));
    return { data };
  }

  /** Batal gerakan — alasan wajib (INV-BR05). */
  @Post(":id/batal")
  @HttpCode(HttpStatus.OK)
  @ApiIdParam()
  @ApiZodBody(gerakanBatalSchema)
  @ApiZodOk({ data: gerakanStokViewSchema, description: "Gerakan dibatalkan (saldo di-recompute)." })
  @ApiAuthProblems()
  @ApiProblem400()
  @ApiProblem404("Gerakan tidak ditemukan (INV-018).")
  @ApiProblem409("Gerakan final (INV-012).")
  async batal(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(gerakanBatalSchema, body);
    const data = await this.gerakan.batal(id, dto, mutationCtx(user, req));
    return { data };
  }

  /** Reservasi stok picking (D-29) — cukup saldo efektif → TERRESERVASI. */
  @Post(":id/reservasi")
  @HttpCode(HttpStatus.OK)
  @ApiIdParam()
  @ApiZodOk({ data: gerakanStokViewSchema, description: "Gerakan TERRESERVASI + TERJADWAL (dipesan ikut recompute)." })
  @ApiAuthProblems()
  @ApiProblem404("Gerakan tidak ditemukan (INV-018).")
  @ApiProblem409("Saldo efektif kurang (INV-010) / status tak bisa direservasi (INV-003/012).")
  async reservasi(
    @Param("id") id: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const data = await this.gerakan.reservasi(id, mutationCtx(user, req));
    return { data };
  }

  /** Batal reservasi — reservasi kembali TIDAK, status tetap. */
  @Post(":id/batal-reservasi")
  @HttpCode(HttpStatus.OK)
  @ApiIdParam()
  @ApiZodOk({ data: gerakanStokViewSchema, description: "Reservasi dilepas (status tetap)." })
  @ApiAuthProblems()
  @ApiProblem404("Gerakan tidak ditemukan (INV-018).")
  @ApiProblem409("Tidak sedang TERRESERVASI (INV-003).")
  async batalReservasi(
    @Param("id") id: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const data = await this.gerakan.batalReservasi(id, mutationCtx(user, req));
    return { data };
  }
}
