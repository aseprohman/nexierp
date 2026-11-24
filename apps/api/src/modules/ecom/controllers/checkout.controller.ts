/**
 * Controller CHECKOUT modul ECOM (F05) → /ecom/ongkir + /ecom/checkout —
 * portal MEMBER & TAMU (guard opsional PortalAuthGuard):
 *
 * GET  /ecom/checkout/channel-bayar — channel AKTIF konfigurasi AKTIF
 *                             pasangan CFG-PGW-01 (keputusan pemilik
 *                             2026-11-19: pembeli memilih channel yang
 *                             diaktifkan admin; idPgwChannel dikirim balik
 *                             saat checkout; kosong = gateway tak tersedia)
 * POST /ecom/ongkir/hitung  — kalkulasi tarif SHP live (M55/IN-09) →
 *                             EcomOpsiKirimView {kalkulasiRef, opsi[]}
 *                             (harga display; FINAL dihitung ulang checkout)
 * POST /ecom/checkout       — bentuk pesanan_web MENUNGGU_PEMBAYARAN
 *                             (recompute total server BR05/07/12/14; nomor WO
 *                             numbering; poin REDEEM ledger utk
 *                             TRANSFER_MANUAL; keranjang kosong dalam tx;
 *                             M50 intent PGW utk GATEWAY — ids channel
 *                             pilihan pembeli / fallback AKTIF pertama).
 */
import { Body, Controller, Get, Post, Req, UseGuards } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import type { RequestLike } from "@/core/auth";
import { CurrentUser, type AuthenticatedUser } from "@/core/rbac";
import {
  ApiProblem,
  ApiProblem400,
  ApiProblem401,
  ApiProblem403,
  ApiProblem409,
  ApiZodBody,
  ApiZodOk,
  parseWith,
} from "@/core/common";
import {
  ecomChannelBayarViewSchema,
  ecomCheckoutSchema,
  ecomOngkirHitungSchema,
  ecomOpsiKirimViewSchema,
  ecomPesananWebViewSchema,
} from "@nexierp/schemas";

import { PortalAuthGuard } from "@/modules/ecom/shared/portal-guard";
import { OngkirService } from "@/modules/ecom/services/ongkir.service";
import { CheckoutService } from "@/modules/ecom/services/checkout.service";

@ApiTags("ecom-checkout")
@UseGuards(PortalAuthGuard)
@Controller("ecom")
export class CheckoutController {
  constructor(
    private readonly ongkir: OngkirService,
    private readonly checkoutSvc: CheckoutService,
  ) {}

  @Get("checkout/channel-bayar")
  @ApiZodOk({
    data: z.array(ecomChannelBayarViewSchema),
    description:
      "Channel bayar GATEWAY utk pembeli — channel AKTIF konfigurasi AKTIF pasangan CFG-PGW-01 " +
      "(fee hanya informasi; dibekukan server PGW dari kolom channel saat charge).",
  })
  @ApiProblem401("Tanpa sesi pembeli (JWT/x-device-key).")
  async channelBayar() {
    return { data: await this.checkoutSvc.channelBayar() };
  }

  @Post("ongkir/hitung")
  @ApiZodBody(
    ecomOngkirHitungSchema,
    "Kalkulasi ongkir LIVE via SHP (M55): kelurahan tujuan (idCoreKelurahanKirim). Berat total dihitung SERVER dari keranjang pembeli (Σ inv_produk.berat_gram × qty); beratGramTotal body hanya fallback klien lama.",
  )
  @ApiZodOk({
    data: ecomOpsiKirimViewSchema,
    description:
      "Opsi kurir LIVE (harga BEKU display) + kalkulasiRef — pasangan kalkulasiRef/opsiRef wajib dikirim balik saat checkout; harga FINAL dihitung ulang server dari SHP fresh (ECOM-BR12).",
  })
  @ApiProblem400("Body tidak valid.")
  @ApiProblem401("Tanpa sesi pembeli (JWT/x-device-key).")
  @ApiProblem(422, "SHP gagal & fallback CFG-ECOM-15 = BLOKIR (ECOM-014/015); ongkir live belum AKTIF.")
  @ApiProblem(502, "Vendor SHP gagal (SHP-0xx diteruskan).")
  async hitungOngkir(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(ecomOngkirHitungSchema, body);
    return { data: await this.ongkir.hitung(dto, user, req) };
  }

  @Post("checkout")
  @ApiZodBody(
    ecomCheckoutSchema,
    "Checkout (F05): snapshot alamat + opsi kurir (kalkulasiRef/opsiRef pasangan wajib — harga FINAL recompute server) + metode bayar + poinDitukar (hanya TRANSFER_MANUAL). Tamu sesuai CFG-ECOM-01.",
  )
  @ApiZodOk({
    data: ecomPesananWebViewSchema,
    status: 201,
    description:
      "Pesanan WO-{yyyy} MENUNGGU_PEMBAYARAN (snapshot beku) + keranjang kosong (DIPESAN setelah bayar — BR08); GATEWAY membawa gatewayRef/urlBayar M50.",
  })
  @ApiProblem400("Body tidak valid.")
  @ApiProblem401("Sesi pembeli tidak dikenal.")
  @ApiProblem403("Member diblokir (ECOM-018) / tamu nonaktif (CFG-ECOM-01).")
  @ApiProblem409("Hold keranjang berakhir (ECOM-008).")
  @ApiProblem(422, "Kupon/stok/poin/minimum/ongkir tidak sah (ECOM-004/007/010/014/020/021/028).")
  @ApiProblem(502, "Intent PGW gagal (ECOM-025) — pesanan tetap tersimpan MENUNGGU_PEMBAYARAN (bayar lagi = percobaan baru).")
  async checkout(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: RequestLike,
  ) {
    const dto = await parseWith(ecomCheckoutSchema, body);
    return { data: await this.checkoutSvc.checkout(dto, user, req) };
  }
}
