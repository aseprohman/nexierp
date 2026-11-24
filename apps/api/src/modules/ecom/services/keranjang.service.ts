/**
 * Service KERANJANG modul ECOM (F03/F04/F13): keranjang member (JWT core) /
 * tamu perangkat (x-device-key; CFG-ECOM-01 = TAMU), item tambah/ubah/hapus
 * (merge qty katalog+SKU sama — uq hidup), kupon (ECOM-007 validasi server),
 * kosongkan, klaim tamu → member (BR16 idempoten). Harga snapshot cache
 * masuk keranjang — recompute checkout (ECOM-BR05).
 */
import { Inject, Injectable } from "@nestjs/common";

import { DomainError } from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { UnitOfWork, type Db, type Tx } from "@/core/database/unit-of-work";
import { ModuleConfigService } from "@/core/config";
import { diskonKuponEcom, PARAM_ECOM_CFG, type EcomKeranjangView } from "@nexierp/schemas";

import { KeranjangRepository, type KeranjangRow } from "@/modules/ecom/repositories/keranjang.repository";
import { StorefrontRepository } from "@/modules/ecom/repositories/storefront.repository";
import { MasterRepository } from "@/modules/ecom/repositories/master.repository";
import { MemberRepository } from "@/modules/ecom/repositories/member.repository";
import { errKupon, errParam, errStok } from "@/modules/ecom/domain/errors";
import { angka, tanggalIso } from "@/modules/ecom/shared/views";
import { rekapKeranjang } from "@/modules/ecom/domain/hitung-rules";
import { kuponLayak } from "@/modules/ecom/domain/transisi-rules";
import { identitasPembeli } from "@/modules/ecom/shared/views";
import type { AuthenticatedUser } from "@/core/rbac";
import type { RequestLike } from "@/core/auth";

@Injectable()
export class KeranjangService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly config: ModuleConfigService,
    private readonly repo: KeranjangRepository,
    private readonly master: MasterRepository,
    private readonly memberRepo: MemberRepository,
    private readonly storefront: StorefrontRepository,
  ) {}

  /* ================= BACA ================= */

  /** Keranjang aktif milik pembeli (tanpa keranjang → null-view kosong). */
  async baca(user: AuthenticatedUser | undefined, req: RequestLike): Promise<EcomKeranjangView | null> {
    const setel = identitasPembeli(user, req);
    const member = setel.idCoreUsers != null ? await this.memberRepo.resolveByCoreUser(this.db, setel.idCoreUsers) : null;
    if (member?.status === "DIBLOKIR") return null; // diblokir — tanpa keranjang
    const row = await this.repo.keranjangAktif(this.db, member?.id ?? null, setel.sesiRef);
    if (!row) return null;
    return this.repo.mapView(this.db, row);
  }

  /* ================= ITEM ================= */

  /** Tambah item (merge qty utk katalog+SKU sama — uq hidup; ECOM-004 guard ATP). */
  async tambahItem(
    input: { slug: string; qty: number; varianLabel?: string | null },
    user: AuthenticatedUser | undefined,
    req: RequestLike,
  ): Promise<EcomKeranjangView> {
    const setel = identitasPembeli(user, req);
    return this.uow.withTransaction(async (tx) => {
      const member = setel.idCoreUsers != null ? await this.memberRepo.resolveByCoreUser(tx, setel.idCoreUsers) : null;
      if (member?.status === "DIBLOKIR") {
        throw DomainError.forbidden("Akun member diblokir.", "ECOM-018");
      }
      const katalog = await this.master.katalogRowBySlug(tx, input.slug);
      if (!katalog || katalog.status !== "PUBLIK" || katalog.deletedAt != null) {
        throw errParam(`produk "${input.slug}" tidak tersedia (ECOM-BR06).`);
      }
      // Guard ATP sisi keranjang — cache ketersediaan (staleness ≤ 5 menit).
      if (katalog.qtyTersediaCache != null && katalog.qtyTersediaCache <= 0) {
        throw errStok("stok produk habis (cache ketersediaan).");
      }
      const harga = angka(katalog.hargaWeb) ?? 0;
      const keranjang = await this.pastikanKeranjang(tx, member?.id ?? null, setel.sesiRef);
      // Merge: baris hidup katalog+SKU sama → qty naik (bukan duplikat).
      const items = await this.repo.itemsKeranjang(tx, keranjang.id);
      const cocok = items.find(
        (it) => it.i.idEcomKatalogOnline === katalog.id &&
          (it.i.idInvProduk ?? null) === (katalog.idInvProduk ?? null) &&
          (it.i.varianLabel ?? null) === (input.varianLabel ?? null),
      );
      if (cocok) {
        const qtyBaru = cocok.i.qty + input.qty;
        if (katalog.qtyTersediaCache != null && qtyBaru > katalog.qtyTersediaCache) {
          throw errStok(`stok tersisa ${katalog.qtyTersediaCache}.`);
        }
        await this.repo.updateItem(tx, cocok.i.id, { qty: qtyBaru, subtotal: (qtyBaru * harga).toFixed(4) });
      } else {
        await this.repo.insertItem(tx, {
          idEcomKeranjang: keranjang.id,
          idEcomKatalogOnline: katalog.id,
          idInvProduk: katalog.idInvProduk,
          varianLabel: input.varianLabel ?? null,
          qty: input.qty,
          hargaSatuan: harga.toFixed(4),
          subtotal: (input.qty * harga).toFixed(4),
        });
      }
      const segar = await this.repo.keranjangById(tx, keranjang.id);
      const hasil = segar ?? keranjang;
      await this.rekapDanSimpan(tx, hasil);
      const rowFinal = await this.repo.keranjangById(tx, keranjang.id);
      return this.repo.mapView(tx, rowFinal ?? hasil);
    });
  }

  /** Ubah qty item (0 = hapus baris). */
  async ubahItem(idItem: number, qty: number, user: AuthenticatedUser | undefined, req: RequestLike): Promise<EcomKeranjangView> {
    const setel = identitasPembeli(user, req);
    return this.uow.withTransaction(async (tx) => {
      const member = setel.idCoreUsers != null ? await this.memberRepo.resolveByCoreUser(tx, setel.idCoreUsers) : null;
      const keranjang = await this.repo.assertKeranjangAktif(tx, member?.id ?? null, setel.sesiRef, true);
      const item = await this.repo.itemById(tx, keranjang.id, idItem);
      if (!item) {
        throw DomainError.notFound(`Item keranjang id ${idItem} tidak ditemukan.`, "ECOM-003");
      }
      if (qty === 0) {
        await this.repo.hapusItem(tx, idItem);
      } else {
        const katalog = await this.master.katalogRowById(tx, item.idEcomKatalogOnline);
        if (katalog?.qtyTersediaCache != null && qty > katalog.qtyTersediaCache) {
          throw errStok(`stok tersisa ${katalog.qtyTersediaCache}.`);
        }
        const harga = Number(item.hargaSatuan);
        await this.repo.updateItem(tx, idItem, { qty, subtotal: (qty * harga).toFixed(4) });
      }
      await this.rekapDanSimpan(tx, keranjang);
      const rowFinal = await this.repo.keranjangById(tx, keranjang.id);
      return this.repo.mapView(tx, rowFinal ?? keranjang);
    });
  }

  /** Hapus item. */
  async hapusItem(idItem: number, user: AuthenticatedUser | undefined, req: RequestLike): Promise<EcomKeranjangView> {
    return this.ubahItem(idItem, 0, user, req);
  }

  /** Kosongkan keranjang (soft-delete semua item; kupon lepas). */
  async kosongkan(user: AuthenticatedUser | undefined, req: RequestLike): Promise<EcomKeranjangView> {
    const setel = identitasPembeli(user, req);
    return this.uow.withTransaction(async (tx) => {
      const member = setel.idCoreUsers != null ? await this.memberRepo.resolveByCoreUser(tx, setel.idCoreUsers) : null;
      const keranjang = await this.repo.assertKeranjangAktif(tx, member?.id ?? null, setel.sesiRef, true);
      const items = await this.repo.itemsKeranjang(tx, keranjang.id);
      for (const it of items) await this.repo.hapusItem(tx, it.i.id);
      await this.repo.updateKeranjang(tx, keranjang.id, {
        idEcomKupon: null,
        diskonKupon: "0",
        subtotal: "0",
        version: keranjang.version + 1,
        updatedAt: new Date(),
      });
      const rowFinal = await this.repo.keranjangById(tx, keranjang.id);
      return this.repo.mapView(tx, rowFinal ?? keranjang);
    });
  }

  /* ================= KUPON (F04 — ECOM-007) ================= */

  /** Pasang kupon (validasi server: status/periode/kuota/syarat/milik/produk). */
  async pasangKupon(kode: string, user: AuthenticatedUser | undefined, req: RequestLike): Promise<EcomKeranjangView> {
    const setel = identitasPembeli(user, req);
    return this.uow.withTransaction(async (tx) => {
      const member = setel.idCoreUsers != null ? await this.memberRepo.resolveByCoreUser(tx, setel.idCoreUsers) : null;
      const keranjang = await this.repo.assertKeranjangAktif(tx, member?.id ?? null, setel.sesiRef, true);
      const kupon = await this.master.kuponByKode(tx, kode.toUpperCase());
      if (!kupon) throw errKupon(`kupon "${kode}" tidak ditemukan.`);
      const hariIni = tanggalIso(new Date());
      if (!kuponLayak(kupon, hariIni)) throw errKupon("kupon tidak aktif / di luar periode / kuota habis.");
      if (kupon.idEcomMember != null && kupon.idEcomMember !== member?.id) {
        throw errKupon("kupon personal bukan milik Anda.");
      }
      const items = await this.repo.itemsKeranjang(tx, keranjang.id);
      if (items.length === 0) throw errKupon("keranjang kosong.");
      if (kupon.idEcomKatalogOnline != null && !items.some((it) => it.i.idEcomKatalogOnline === kupon.idEcomKatalogOnline)) {
        throw errKupon("kupon hanya berlaku untuk produk terkait yang tidak ada di keranjang.");
      }
      const rekap = rekapKeranjang(items.map((it) => ({ qty: it.i.qty, hargaSatuan: Number(it.i.hargaSatuan) })), {
        jenis: kupon.jenis,
        persen: angka(kupon.persen),
        nilai: angka(kupon.nilai),
        nilaiMaks: angka(kupon.nilaiMaks),
      });
      const minimum = Number(kupon.syaratMinimum ?? 0);
      if (minimum > 0 && rekap.subtotal < minimum) {
        throw errKupon(`syarat minimum belanja Rp ${minimum} belum terpenuhi.`);
      }
      // Kuota per pemilik (kuotaPerPelanggan) — member via pesanan; tamu lewati (tak terlacak).
      if (member != null) {
        const pemakaian = await this.master.hitungPemakaianKuponMember(tx, kupon.id, member.id);
        if (pemakaian >= kupon.kuotaPerPelanggan) throw errKupon("kuota pemakaian kupon per pembeli habis.");
      }
      await this.repo.updateKeranjang(tx, keranjang.id, {
        idEcomKupon: kupon.id,
        diskonKupon: rekap.diskonKupon.toFixed(4),
        version: keranjang.version + 1,
        updatedAt: new Date(),
      });
      const rowFinal = await this.repo.keranjangById(tx, keranjang.id);
      return this.repo.mapView(tx, rowFinal ?? keranjang);
    });
  }

  /** Lepas kupon. */
  async lepasKupon(user: AuthenticatedUser | undefined, req: RequestLike): Promise<EcomKeranjangView> {
    const setel = identitasPembeli(user, req);
    return this.uow.withTransaction(async (tx) => {
      const member = setel.idCoreUsers != null ? await this.memberRepo.resolveByCoreUser(tx, setel.idCoreUsers) : null;
      const keranjang = await this.repo.assertKeranjangAktif(tx, member?.id ?? null, setel.sesiRef, true);
      await this.repo.updateKeranjang(tx, keranjang.id, {
        idEcomKupon: null,
        diskonKupon: "0",
        version: keranjang.version + 1,
        updatedAt: new Date(),
      });
      const rowFinal = await this.repo.keranjangById(tx, keranjang.id);
      return this.repo.mapView(tx, rowFinal ?? keranjang);
    });
  }

  /* ================= KLAIM TAMU (F13/BR16) ================= */

  /**
   * Klaim keranjang/wishlist/pesanan tamu → member (idempoten; merge qty).
   * Device key dibaca LANGSUNG dari header — BUKAN `identitasPembeli` (yang
   * membuang `x-device-key` saat JWT ada → sesiRef selalu null → klaim
   * selalu no-op; keranjang tamu yatim setelah login). FE portal mengirim
   * `x-device-key` persisten (localStorage) di SEMUA request — termasuk
   * pasca-login (auth-aksi-hooks sinkronPascaLogin → POST /keranjang/klaim).
   */
  async klaim(user: AuthenticatedUser, req: RequestLike): Promise<{ klaim: true }> {
    const raw = req.headers["x-device-key"];
    const device = Array.isArray(raw) ? raw[0] : raw;
    const sesiRef = device != null && device.trim().length >= 8 ? device.trim().slice(0, 150) : null;
    if (sesiRef == null) return { klaim: true }; // tanpa jejak tamu — idempoten
    return this.uow.withTransaction(async (tx) => {
      const member = await this.memberRepo.resolveByCoreUser(tx, user.id);
      if (!member) throw DomainError.notFound("Member tidak ditemukan.", "ECOM-017");
      if (member.status === "DIBLOKIR") throw DomainError.forbidden("Akun member diblokir.", "ECOM-018");
      // 1) Pesanan & keranjang historis tamu → member (idempoten UPDATE
      //    WHERE NULL; keranjang AKTIF diKECUALIKAN — klaimDataTamu, uq
      //    member-aktif ditangani merge di bawah).
      await this.memberRepo.klaimDataTamu(tx, sesiRef, member.id);
      // 2) Keranjang AKTIF tamu yang bentrok uq member aktif → merge qty item.
      const keranjangTamu = await this.repo.keranjangAktif(tx, null, sesiRef);
      const keranjangMember = await this.repo.keranjangAktif(tx, member.id, null);
      if (keranjangTamu && keranjangTamu.id !== keranjangMember?.id) {
        const itemsTamu = await this.repo.itemsKeranjang(tx, keranjangTamu.id);
        if (keranjangMember == null) {
          // Ambil alih keranjang tamu jadi milik member (sudah di-UPDATE di atas).
          await this.repo.updateKeranjang(tx, keranjangTamu.id, {
            sesiRef: null,
            idEcomMember: member.id,
            version: keranjangTamu.version + 1,
            updatedAt: new Date(),
          });
        } else {
          // Merge item ke keranjang member lalu batalkan keranjang tamu.
          for (const it of itemsTamu) {
            const itemsMember = await this.repo.itemsKeranjang(tx, keranjangMember.id);
            const cocok = itemsMember.find(
              (m) => m.i.idEcomKatalogOnline === it.i.idEcomKatalogOnline && (m.i.idInvProduk ?? null) === (it.i.idInvProduk ?? null) &&
                (m.i.varianLabel ?? null) === (it.i.varianLabel ?? null),
            );
            if (cocok) {
              const qtyBaru = cocok.i.qty + it.i.qty;
              await this.repo.updateItem(tx, cocok.i.id, { qty: qtyBaru, subtotal: (qtyBaru * Number(it.i.hargaSatuan)).toFixed(4) });
            } else {
              await this.repo.insertItem(tx, {
                idEcomKeranjang: keranjangMember.id,
                idEcomKatalogOnline: it.i.idEcomKatalogOnline,
                idInvProduk: it.i.idInvProduk,
                varianLabel: it.i.varianLabel,
                qty: it.i.qty,
                hargaSatuan: it.i.hargaSatuan,
                subtotal: it.i.subtotal,
              });
            }
          }
          await this.rekapDanSimpan(tx, keranjangMember);
          await this.repo.updateKeranjang(tx, keranjangTamu.id, {
            status: "DIBATALKAN",
            idEcomMember: member.id,
            version: keranjangTamu.version + 1,
            updatedAt: new Date(),
          });
        }
      }
      // 3) Wishlist tamu → member (F16 merge — storefront repo).
      await this.storefront.klaimWishlistTamu(tx, sesiRef, member.id);
      return { klaim: true };
    });
  }

  /* ================= HELPER ================= */

  /** Pastikan ada keranjang AKTIF milik pembeli (buat bila belum ada). */
  private async pastikanKeranjang(tx: Tx, idEcomMember: number | null, sesiRef: string | null): Promise<KeranjangRow> {
    const ada = await this.repo.keranjangAktif(tx, idEcomMember, sesiRef);
    if (ada) return ada;
    if (idEcomMember == null && (sesiRef ?? "").length < 8) {
      // CFG-ECOM-01 WAJIB_AKUN → tamu ditolak di controller (auth); defense.
      throw DomainError.unauthorized("Checkout tamu nonaktif (CFG-ECOM-01) — masuk akun.");
    }
    const holdMenit = (await this.config.getNumber("ecom", PARAM_ECOM_CFG.HOLD_KERANJANG_MENIT, 0, tx)) ?? 0;
    const hold = holdMenit > 0 ? new Date(Date.now() + holdMenit * 60_000) : null;
    return this.repo.insertKeranjang(tx, {
      entityId: this.repo.entityId(),
      sesiRef: idEcomMember == null ? sesiRef : null,
      idEcomMember: idEcomMember ?? null,
      idSlsPelanggan: null,
      idEcomKupon: null,
      subtotal: "0",
      diskonKupon: "0",
      holdBerakhirAt: hold,
      status: "AKTIF",
    });
  }

  /** Rekap subtotal server-side (ECOM-BR05) + simpan cache header. */
  private async rekapDanSimpan(tx: Tx, keranjang: KeranjangRow): Promise<void> {
    const items = await this.repo.itemsKeranjang(tx, keranjang.id);
    const kupon = keranjang.idEcomKupon != null
      ? await this.master.kuponById(tx, keranjang.idEcomKupon)
      : null;
    const diskon =
      kupon && kupon.jenis !== "GRATIS_ONGKIR"
        ? diskonKuponEcom(kupon.jenis, angka(kupon.persen) ?? 0, angka(kupon.nilai) ?? 0, angka(kupon.nilaiMaks), items.reduce((a, it) => a + Number(it.i.subtotal), 0))
        : 0;
    const subtotal = items.reduce((a, it) => a + Number(it.i.subtotal), 0);
    await this.repo.updateKeranjang(tx, keranjang.id, {
      subtotal: subtotal.toFixed(4),
      diskonKupon: diskon.toFixed(4),
      updatedAt: new Date(),
    });
  }
}
