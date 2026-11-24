/**
 * Service CHECKOUT modul ECOM (F05) — transaksi inti portal:
 *  1. Validasi alur: keranjang AKTIF milik pembeli (BR03), isi > 0, hold
 *     berlaku (CFG-ECOM-10 — ECOM-008), tamu diizinkan CFG-ECOM-01.
 *  2. Recompute server (BR05/BR07/BR12/BR14): harga item = katalog/flash
 *     TERKINI (bukan cache keranjang), diskon kupon re-hit, minimum belanja
 *     CFG-ECOM-07, ongkir = harga fallback CFG-ECOM-15 FLAT/GRATIS
 *     (kalkulasi tarif live vendor kurir dihapus bersama modul shipment),
 *     biaya layanan CFG-ECOM-12, poin redeem (cap & saldo — CFG-ECOM-14).
 *  3. Nomor WO numbering anti-race (seed web_order WO-{yyyy}).
 *  4. SATU tx: insert pesanan_web MENUNGGU_PEMBAYARAN + items beku + snapshot
 *     alamat/opsi kirim + keranjang kosong (item soft-delete, header DIPESAN
 *     ditanam SETELAH bayar — ECOM-BR08) + riwayat DIBUAT + audit + ledger
 *     REDEEM poin (idempoten per WO) + hold kedaluwarsa CFG-ECOM-13.
 *  5. Pembayaran SATU JALUR transfer manual (verifikasi CS F06) — intent
 *     gateway M50 dihapus bersama modul payment-gateway; gatewayRef/urlBayar
 *     tetap null (kolom dipertahankan utk kompat view).
 */
import { Inject, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";

import { DomainError } from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { UnitOfWork, type Db } from "@/core/database/unit-of-work";
import { ModuleConfigService } from "@/core/config";
import { z } from "zod";

import { newEntityId, NumberingService } from "@/core/numbering";
import { OutboxService } from "@/core/outbox";
import { AuditService } from "@/core/audit";
import {
  diskonKuponEcom,
  PARAM_ECOM_CFG,
  ecomCheckoutSchema,
  type EcomChannelBayarView,
  type EcomOpsiKirimView,
  type EcomPesananWebView,
} from "@nexierp/schemas";

import { KeranjangRepository } from "@/modules/ecom/repositories/keranjang.repository";
import { MasterRepository } from "@/modules/ecom/repositories/master.repository";
import { MemberRepository } from "@/modules/ecom/repositories/member.repository";
import { PesananRepository, type PesananBaru, type PesananRow } from "@/modules/ecom/repositories/pesanan.repository";
import { mutationActor, mutationCtx, angka, tanggalIso, identitasPembeli, formatNomorEcom } from "@/modules/ecom/shared/views";
import { CTX_SISTEM } from "@/modules/ecom/shared/ctx";
import { OngkirService } from "@/modules/ecom/services/ongkir.service";
import type {
  HasilOngkirCheckout,
  OpsiKirimSnapshot,
} from "@/modules/ecom/types/ecom-types";
import {
  angkaCfg,
  totalBeratGramItems,
  biayaLayanan,
  cekRedeemPoin,
  layakMinimumBelanja,
  rekapCheckout,
} from "@/modules/ecom/domain/hitung-rules";
import {
  errHoldBerakhir,
  errKupon,
  errMemberDiblokir,
  errOngkir,
  errOngkirFallback,
  errParam,
  errPoinKurang,
  errRedeemCap,
  errStok,
} from "@/modules/ecom/domain/errors";
import type { AuthenticatedUser } from "@/core/rbac";
import type { RequestLike } from "@/core/auth";

/**
 * Input checkout dari controller — hasil parse `ecomCheckoutSchema` SATU
 * SUMBER (guard G8; mirror hand-made lama dihapus bersama field
 * `idPgwChannel` keputusan pemilik 2026-11-19).
 */
export type CheckoutInput = z.infer<typeof ecomCheckoutSchema>;

@Injectable()
export class CheckoutService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly config: ModuleConfigService,
    private readonly numbering: NumberingService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly keranjangRepo: KeranjangRepository,
    private readonly master: MasterRepository,
    private readonly memberRepo: MemberRepository,
    private readonly pesananRepo: PesananRepository,
    private readonly ongkir: OngkirService,
  ) {}

  /* ================= CHECKOUT ================= */

  /**
   * Checkout keranjang → pesanan web MENUNGGU_PEMBAYARAN (lihat header
   * berkas). Tx bisnis SATU; intent M50 DI LUAR tx pasca commit.
   */
  async checkout(input: CheckoutInput, user: AuthenticatedUser | undefined, req: RequestLike): Promise<EcomPesananWebView> {
    const setel = identitasPembeli(user, req);
    const ctx = user != null ? mutationCtx(user, req) : CTX_SISTEM;
    if (setel.idCoreUsers == null && (setel.sesiRef ?? "").length < 8) {
      throw DomainError.unauthorized("Sesi pembeli tidak dikenal.");
    }

    // (a) Prasyarat CFG + keranjang (baca di tx utama).
    const tamuAktif = await this.cfgString(PARAM_ECOM_CFG.TAMU, "TAMU");
    if (setel.idCoreUsers == null && tamuAktif !== "TAMU") {
      throw DomainError.forbidden("Checkout tanpa akun nonaktif (CFG-ECOM-01) — masuk akun.");
    }
    // Metode bayar SATU JALUR transfer manual — integrasi gateway (dulu
    // facade PGW M50) dihapus bersama modul payment-gateway.
    if (input.metodeBayar === "GATEWAY") {
      throw errParam("metode gateway tidak tersedia — pembayaran transfer manual (CFG-ECOM-02).");
    }

    const hasil = await this.uow.withTransaction(async (tx) => {
      const member = setel.idCoreUsers != null ? await this.memberRepo.resolveByCoreUser(tx, setel.idCoreUsers) : null;
      if (member?.status === "DIBLOKIR") throw errMemberDiblokir();
      const keranjang = await this.keranjangRepo.keranjangAktif(tx, member?.id ?? null, setel.sesiRef);
      if (!keranjang) throw errParam("keranjang kosong — tambah produk dahulu.");
      if (keranjang.holdBerakhirAt != null && keranjang.holdBerakhirAt.getTime() <= Date.now()) {
        throw errHoldBerakhir();
      }
      const items = await this.keranjangRepo.itemsKeranjang(tx, keranjang.id);
      if (items.length === 0) throw errParam("keranjang kosong — tambah produk dahulu.");

      // (b) Harga item TERKINI (katalog/flash aktif — ECOM-BR15) + guard stok.
      const idKatalogs = [...new Set(items.map((it) => it.i.idEcomKatalogOnline))];
      const katalogs = new Map<number, Awaited<ReturnType<MasterRepository["katalogRowById"]>>>();
      for (const id of idKatalogs) katalogs.set(id, await this.master.katalogRowById(tx, id));
      const flashAktif = await this.master.flashAktifUntukKatalog(tx, idKatalogs, new Date());
      const itemHarga: Array<{ qty: number; hargaSatuan: number; idKatalog: number; judul: string; idInvProduk: number | null; varianLabel: string | null }> = [];
      for (const it of items) {
        const katalog = katalogs.get(it.i.idEcomKatalogOnline);
        if (!katalog || katalog.status !== "PUBLIK" || katalog.deletedAt != null) {
          throw errParam(`produk "${it.judul ?? it.i.idEcomKatalogOnline}" tidak lagi tersedia (ECOM-BR06).`);
        }
        const flash = flashAktif.get(katalog.id);
        const hargaFlash = flash && flash.terpakai < flash.kuota ? flash.hargaFlash : null;
        const harga = hargaFlash ?? angka(katalog.hargaWeb) ?? 0;
        if (katalog.qtyTersediaCache != null && it.i.qty > katalog.qtyTersediaCache) {
          throw errStok(`produk "${katalog.judul}" stok tersisa ${katalog.qtyTersediaCache}.`);
        }
        itemHarga.push({
          qty: it.i.qty,
          hargaSatuan: harga,
          idKatalog: katalog.id,
          judul: katalog.judul,
          idInvProduk: it.i.idInvProduk,
          varianLabel: it.i.varianLabel,
        });
      }

      // (c) Kupon keranjang → re-hit diskon terhadap harga terkini (BR05).
      const kupon = keranjang.idEcomKupon != null ? await this.master.kuponById(tx, keranjang.idEcomKupon) : null;
      if (kupon) {
        const hariIni = tanggalIso(new Date());
        const subtotalSementara = itemHarga.reduce((a, i) => a + i.qty * i.hargaSatuan, 0);
        const diskonSah =
          kupon.status === "AKTIF" &&
          (kupon.periodeBerakhir == null || hariIni <= kupon.periodeBerakhir) &&
          (kupon.kuotaTotal == null || kupon.kuotaTerpakai < kupon.kuotaTotal);
        if (!diskonSah) throw errKupon("kupon tidak lagi sah — checkout ulang tanpa kupon.");
        if (kupon.idEcomKatalogOnline != null && !idKatalogs.includes(kupon.idEcomKatalogOnline)) {
          throw errKupon("produk terikat kupon tidak ada di keranjang.");
        }
        const minimum = Number(kupon.syaratMinimum ?? 0);
        if (minimum > 0 && subtotalSementara < minimum) throw errKupon("syarat minimum belanja belum terpenuhi.");
      }

      // (d) Poin redeem (CFG-ECOM-14; hanya TRANSFER_MANUAL — zod + defense).
      const poinCfgRaw = await this.config.getJson<Record<string, unknown>>("ecom", PARAM_ECOM_CFG.POIN_KONFIG, { aktif: false, earn_per_nominal: 0, redeem_cap_persen: 0, masa_hangus_hari: 365 }, tx);
      const poinAktif = poinCfgRaw?.["aktif"] === true;
      const capPersen = angkaCfg(String(poinCfgRaw?.["redeem_cap_persen"] ?? "0"), 0);
      let poinDitukar = input.poinDitukar;
      if (poinDitukar > 0) {
        if (!poinAktif) throw errPoinKurang("fitur poin nonaktif (CFG-ECOM-14).");
        if (member == null) throw errPoinKurang("poin hanya untuk member.");
        const subtotalSementara = itemHarga.reduce((a, i) => a + i.qty * i.hargaSatuan, 0);
        const issue = cekRedeemPoin(poinDitukar, member.saldoPoin, capPersen, Math.max(0, subtotalSementara));
        if (issue != null) throw issue.includes("cap") ? errRedeemCap(issue) : errPoinKurang(issue);
      }

      // (e) Ongkir — HARGA FINAL dari kalkulasi SHP fresh (BR12) +
      //     fallback CFG-ECOM-15 (BLOKIR/FLAT/GRATIS) bila SHP gagal.
      //     Berat dari join repository (item/katalog → master INV) — aturan
      //     penjumlahan satu sumber dengan pratinjau ongkir (hitung-rules).
      const beratGram = totalBeratGramItems(
        items.map((it) => ({ beratGram: it.beratGram, qty: it.i.qty })),
      );
      const ongkir = await this.ongkirFinal(input, beratGram);

      // (f) Biaya layanan CFG-ECOM-12 (IKUT_VENDOR = 0 — fee dibekukan PGW).
      const modeFee = await this.cfgString(PARAM_ECOM_CFG.BIAYA_LAYANAN, "IKUT_VENDOR");
      const fee = biayaLayanan(modeFee, 0);

      // (g) Minimum belanja CFG-ECOM-07 (BR07 — sebelum ongkir/poin).
      const minimumBelanja = (await this.config.getNumber("ecom", PARAM_ECOM_CFG.NOMINAL_MANUAL, 0, tx)) ?? 0;
      const subtotalBruto = itemHarga.reduce((a, i) => a + i.qty * i.hargaSatuan, 0);
      const diskonKupon =
        kupon && kupon.jenis !== "GRATIS_ONGKIR"
          ? diskonKuponEcom(kupon.jenis, angka(kupon.persen) ?? 0, angka(kupon.nilai) ?? 0, angka(kupon.nilaiMaks), subtotalBruto)
          : 0;
      if (!layakMinimumBelanja(subtotalBruto - diskonKupon, minimumBelanja)) {
        throw errParam(`minimum belanja per checkout Rp ${minimumBelanja} (ECOM-BR07).`);
      }

      // (h) Rekap total & nomor WO (numbering anti-race).
      const rekap = rekapCheckout({ items: itemHarga, kupon: kupon ? { jenis: kupon.jenis, persen: angka(kupon.persen), nilai: angka(kupon.nilai), nilaiMaks: angka(kupon.nilaiMaks) } : null, ongkir: ongkir.ongkir, biayaLayanan: fee, poinDitukar });
      const alloc = await this.numbering.allocate(tx, "ecom", "web_order", { prefix: "WO-{yyyy}", padding: 4 });
      const nomor = formatNomorEcom(alloc, new Date());
      const kedaluwarsaJam = (await this.config.getNumber("ecom", PARAM_ECOM_CFG.KEDALUWARSA_BAYAR_JAM, 60, tx)) ?? 60;
      const kedaluwarsaBayarAt = new Date(Date.now() + Math.max(kedaluwarsaJam, 0.1) * 3_600_000);

      // (i) Insert pesanan + items beku + riwayat DIBUAT + audit + REDEEM poin.
      const metodeLabel = "TRANSFER_MANUAL";
      const pesanan = await this.pesananRepo.insertPesanan(tx, {
        entityId: newEntityId(),
        nomor,
        idEcomKeranjang: keranjang.id,
        idEcomMember: member?.id ?? null,
        idSlsPelanggan: null,
        idEcomKupon: kupon?.id ?? null,
        namaPembeli: member?.nama ?? input.penerima,
        email: member?.email ?? null,
        telepon: member?.telepon ?? input.telepon,
        alamatKirim: input.alamatKirim,
        idCoreKelurahanKirim: input.idCoreKelurahanKirim,
        kodePosKirim: input.kodePosKirim ?? null,
        nilaiSubtotal: rekap.subtotal.toFixed(4),
        diskonKupon: rekap.diskonKupon.toFixed(4),
        ongkir: rekap.ongkir.toFixed(4),
        biayaLayanan: rekap.biayaLayanan.toFixed(4),
        nilaiTotal: rekap.nilaiTotal.toFixed(4),
        metodeBayar: metodeLabel,
        kedaluwarsaBayarAt,
        statusBayar: "BELUM_BAYAR",
        status: "MENUNGGU_PEMBAYARAN",
        statusKonversi: "MENUNGGU",
        poinDitukar: rekap.poinDitukar,
        sesiPerangkat: setel.sesiRef,
        kalkulasiRef: ongkir.kalkulasiRef,
        opsiRef: ongkir.opsiRef,
        opsiKirim: ongkir.snapshot as unknown as Record<string, unknown>,
      } satisfies PesananBaru);
      await this.pesananRepo.insertItems(
        tx,
        itemHarga.map((i) => ({
          idEcomPesananWeb: pesanan.id,
          idEcomKatalogOnline: i.idKatalog,
          idInvProduk: i.idInvProduk,
          varianLabel: i.varianLabel,
          judul: i.judul,
          qty: i.qty,
          hargaSatuan: i.hargaSatuan.toFixed(4),
          subtotal: (i.qty * i.hargaSatuan).toFixed(4),
        })),
      );
      await this.pesananRepo.insertRiwayat(tx, {
        entityId: newEntityId(),
        idEcomPesananWeb: pesanan.id,
        kejadian: "DIBUAT",
        catatan: `Checkout keranjang #${keranjang.id} — total Rp ${rekap.nilaiTotal} (ongkir Rp ${rekap.ongkir}, poin ${rekap.poinDitukar}).`,
        idCoreUsersAktor: null,
        waktu: new Date(),
      });
      if (rekap.poinDitukar > 0 && member != null) {
        await this.memberRepo.mutasiPoin(
          tx,
          {
            entityId: newEntityId(),
            idEcomMember: member.id,
            idEcomPesananWeb: pesanan.id,
            tipe: "REDEEM",
            jumlah: rekap.poinDitukar,
            referensi: nomor,
            idCoreUsersAktor: null,
            catatan: `Redeem checkout ${nomor}`,
          },
          "TURUN",
        );
      }
      await this.audit.append(tx, [
        {
          moduleKey: "ecom",
          entityType: "ecom_pesanan_web",
          entityId: String(pesanan.id),
          action: "checkout",
          afterValue: { nomor, nilaiTotal: rekap.nilaiTotal, metode: metodeLabel, poin: rekap.poinDitukar },
          actor: mutationActor(ctx),
        },
      ]);

      // (j) Kosongkan keranjang dalam tx (header tetap AKTIF — DIPESAN setelah
      //     bayar terverifikasi, ECOM-BR08/§4.2).
      const itemsBeku = await this.keranjangRepo.itemsKeranjang(tx, keranjang.id);
      for (const it of itemsBeku) await this.keranjangRepo.hapusItem(tx, it.i.id);
      await this.keranjangRepo.updateKeranjang(tx, keranjang.id, {
        idEcomKupon: null,
        diskonKupon: "0",
        subtotal: "0",
        version: keranjang.version + 1,
        updatedAt: new Date(),
      });

      return { pesanan, rekap, metodeLabel, nomor };
    });

    // (k) Respons — view terkini (tanpa gateway: gatewayRef/urlBayar tetap
    //     null; pembayaran via bukti transfer manual — F06).
    const view = await this.uow.withTransaction(async (tx) => {
      const row = await this.pesananRepo.pesananById(tx, hasil.pesanan.id);
      if (!row) throw DomainError.internal("Pesanan hilang pasca checkout.");
      return this.pesananRepo.mapView(tx, row);
    });
    return view;
  }

  /* ================= HELPER ONGKIR FINAL (BR12) ================= */

  /**
   * Harga ongkir FINAL: ambil daftar opsi tarif (satu jalur fallback
   * CFG-ECOM-15) → cari opsi (opsiRef) = input.opsiRef → harga. Pratinjau
   * gagal/BLOKIR → BLOKIR (422 ECOM-014/015); tanpa opsi terpilih saat
   * fallback → snapshot FALLBACK (kalkulasiRef/opsiRef dummy memenuhi CHECK).
   */
  private async ongkirFinal(input: CheckoutInput, beratGram: number): Promise<HasilOngkirCheckout> {
    const fallback = await this.cfgString(PARAM_ECOM_CFG.FALLBACK_SHIP, "BLOKIR");
    let opsi: EcomOpsiKirimView["opsi"] = [];
    let gagal: unknown = null;
    try {
      const hasil = await this.ongkir.hitung({ idCoreKelurahanKirim: input.idCoreKelurahanKirim, beratGramTotal: beratGram });
      opsi = hasil.opsi;
    } catch (e) {
      gagal = e;
    }
    if (opsi.length > 0) {
      const pilih = opsi.find((o) => `${o.kodeKurir}:${o.kodeLayanan}` === input.opsiRef || o.opsiRef === input.opsiRef);
      if (!pilih) throw errOngkir("opsi kurir terpilih tidak ada pada kalkulasi sah (ECOM-BR12).");
      const dipilih = { ...pilih, harga: pilih.harga };
      return {
        ongkir: pilih.harga,
        kalkulasiRef: input.kalkulasiRef,
        opsiRef: input.opsiRef,
        snapshot: {
          sumber: "FALLBACK",
          kalkulasiRef: input.kalkulasiRef,
          opsi,
          dipilih,
        } satisfies OpsiKirimSnapshot,
      };
    }
    if (fallback === "BLOKIR") {
      throw errOngkirFallback(
        `kalkulasi ongkir SHP gagal — coba ulang (CFG-ECOM-15 = BLOKIR): ${gagal instanceof Error ? gagal.message : "tanpa opsi"}`,
      );
    }
    const ongkir = this.ongkir.ongkirFallback(fallback === "FLAT" ? "FLAT" : "GRATIS");
    return {
      ongkir,
      kalkulasiRef: `FALLBACK-${randomUUID()}`,
      opsiRef: `FALLBACK:${fallback}`,
      snapshot: {
        sumber: "FALLBACK",
        modeFallback: fallback as "FLAT" | "GRATIS",
        kalkulasiRef: "-",
        opsi: [],
        dipilih: null,
      },
    };
  }

  /** CFG string helper. */
  private async cfgString(paramKey: string, fallback: string): Promise<string> {
    const v = await this.config.getString("ecom", paramKey, fallback);
    return v ?? fallback;
  }

  /* ================= CHANNEL BAYAR (F05) ================= */

  /**
   * Daftar channel bayar untuk pembeli portal — STATIS transfer manual
   * (integrasi gateway PGW M50 dihapus bersama modul payment-gateway).
   * Endpoint `GET /ecom/checkout/channel-bayar` tetap ada agar FE portal
   * tidak berubah: satu channel TRANSFER tanpa fee.
   */
  async channelBayar(): Promise<EcomChannelBayarView[]> {
    return [
      {
        idPgwKonfigurasiVendor: 0,
        idPgwChannel: 0,
        kodeChannel: "transfer_manual",
        nama: "Transfer Manual",
        kodeMetodeBayar: "TRANSFER",
        feeJenis: "TANPA",
        feePersen: null,
        feeNominal: null,
      },
    ];
  }
}
