/**
 * Service Produk (INV-F01) — kartu induk barang/bahan/jasa + varian (D-17).
 *
 * Aturan: SKU unik global; hapus diblokir bila pernah dirujuk gerakan/lot
 * (INV-002); jasa tidak menjejak stok (divalidasi schemas); saldoOnHand
 * agregat dari READMODEL inv_saldo_stok; lookup ringkas utk picker (M36).
 *
 * SLIM — semua query via ProdukRepository
 * (`@/modules/inv/repositories/master/produk.repository`, executor `Db | Tx`
 * diteruskan apa adanya: baca non-tx `this.db`, dalam UoW `tx`). Service
 * tinggal orkestrasi: validasi domain (SKU/barcode, entry varian
 * D-38/D-39/D-42), `uow.withTransaction`, audit, entityId (`newEntityId`),
 * bump versi (STD-07). Mapper baris → view = `produkToView` dari repo.
 */
import { Inject, Injectable } from "@nestjs/common";

import { AuditService } from "@/core/audit";
import { DomainError } from "@/core/common";
import { DB } from "@/core/database/database-tokens";
import { UnitOfWork, type Db } from "@/core/database/unit-of-work";
import { newEntityId } from "@/core/numbering";
import {
  KODE_ERROR_INV,
  susunKunciKombinasi,
  type ProdukLookupView,
  type ProdukView,
} from "@nexierp/schemas";

import type { MutationContext } from "@/modules/inv/shared/inv.views";
import {
  ProdukRepository,
  produkToView,
  type ProdukBaru,
  type ProdukRow,
  type ProdukUbahSet,
} from "@/modules/inv/repositories/master/produk.repository";

@Injectable()
export class ProdukService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly repo: ProdukRepository,
  ) {}

  /* -------------------------------------------------------------- */
  /* Baca                                                            */
  /* -------------------------------------------------------------- */

  /** Daftar produk — paginated + filter status/tipe + search; saldo agregat. */
  async list(query: unknown) {
    return this.repo.list(this.db, query);
  }

  /** Detail produk — 404 INV-018 bila tidak ada / terhapus. */
  async get(idRaw: string): Promise<ProdukView> {
    return this.repo.get(this.db, Number(idRaw));
  }

  /**
   * Lookup ringkas utk picker dokumen (M36) — cari kode/nama/barcode,
   * default 20 baris (maks 200 — FE Combobox filter lokal), hanya produk AKTIF.
   * Param `idInvKategoriProduk` (additive — layar kasir POS) opsional: bila
   * diisi hanya produk kategori itu; tidak diisi = perilaku lama. Kontrak
   * field respons tidak berubah.
   */
  async lookup(
    search?: string,
    barcode?: string,
    limit?: number,
    idInvKategoriProduk?: number,
  ): Promise<ProdukLookupView[]> {
    return this.repo.lookup(this.db, search, barcode, limit, idInvKategoriProduk);
  }

  /* -------------------------------------------------------------- */
  /* Tulis                                                           */
  /* -------------------------------------------------------------- */

  /** Buat produk — SKU unik global; barcode partial-unique hidup; varian D-38. */
  async create(
    input: {
      kodeProduk: string;
      nama: string;
      tipe: string;
      idInvKategoriProduk: number;
      idInvUnitUkur: number;
      jejakStok: boolean;
      barcode?: string | null;
      hargaJual?: number | null;
      hargaBiaya?: number | null;
      stokMinimum: number;
      stokMaksimum?: number | null;
      reorderAktif: boolean;
      /** Template induk varian (D-17) — varian langsung tidak boleh jadi induk. */
      adalahIndukVarian?: boolean;
      beratGram?: number | null;
      volumeCm3?: number | null;
      keterangan?: string | null;
      status: string;
      /** Entry varian langsung (D-38) — divalidasi ketat, junction ditulis satu UoW. */
      varian?: { idInvProdukInduk: number; nilai: { idInvAtribut: number; idInvNilaiAtribut: number }[] } | null;
    },
    ctx: MutationContext,
  ): Promise<ProdukView> {
    return this.uow.withTransaction(async (tx) => {
      await this.repo.assertSkuBebas(tx, input.kodeProduk);
      if (input.barcode) {
        await this.repo.assertBarcodeBebas(tx, input.barcode);
      }
      if (input.varian != null && input.adalahIndukVarian) {
        throw DomainError.badRequest(
          "Varian tidak bisa sekaligus jadi induk varian (D-17/D-39).",
        );
      }
      // Entry varian (D-38): validasi induk/kategori/konfigurasi sebelum insert.
      let kunciKombinasi: string | null = null;
      let hargaJualEfektif: string | null =
        input.hargaJual != null ? input.hargaJual.toFixed(4) : null;
      let hargaBiayaEfektif: string | null =
        input.hargaBiaya != null ? input.hargaBiaya.toFixed(4) : null;
      const pasanganNilai: number[] = [];
      if (input.varian) {
        const v = input.varian;
        const induk = await this.repo.cariIndukVarian(tx, v.idInvProdukInduk);
        if (!induk) {
          throw DomainError.notFound(
            `Induk produk id ${v.idInvProdukInduk} tidak ditemukan (bukan produk induk).`,
            KODE_ERROR_INV.TIDAK_DITEMUKAN,
          );
        }
        if (induk.idInvKategoriProduk !== input.idInvKategoriProduk) {
          throw DomainError.badRequest(
            `Kategori produk (${input.idInvKategoriProduk}) harus sama dengan kategori induk varian (${induk.idInvKategoriProduk}).`,
          );
        }
        // D-39 — pewarisan template ditegakkan: unit, tipe, dan jejak stok
        // varian SELALU mengikuti induk (komentar DDL patch 03: kolom induk
        // adalah "default varian baru"); kustomisasi per varian hanya pada
        // nama/SKU/harga/dll. lewat form produk.
        if (input.idInvUnitUkur !== induk.idInvUnitUkur) {
          throw DomainError.badRequest(
            `Unit varian mengikuti induk (induk memakai unit id ${induk.idInvUnitUkur}, kirim ${input.idInvUnitUkur}).`,
          );
        }
        if (input.tipe !== "BARANG") {
          throw DomainError.badRequest(
            "Varian selalu BARANG — template varian adalah produk fisik per kombinasi.",
          );
        }
        if (!input.jejakStok) {
          throw DomainError.badRequest(
            "Varian selalu menjejak stok (jejakStok=true) — qty hidup per kombinasi.",
          );
        }
        // Konfigurasi atribut induk (wajib + kode utk kunci kanonik D-19).
        const konfigurasi = await this.repo.listKonfigurasiInduk(tx, induk.id);
        const konfigById = new Map(konfigurasi.map((k) => [k.idInvAtribut, k]));
        const wajibIds = konfigurasi.filter((k) => k.wajib).map((k) => k.idInvAtribut);

        // Muat nilai yang dirujuk (hidup).
        const nilaiIds = [...new Set(v.nilai.map((n) => n.idInvNilaiAtribut))];
        const nilaiRows = await this.repo.listNilaiAtributHidup(tx, nilaiIds);
        const nilaiById = new Map(nilaiRows.map((r) => [r.id, r]));

        // Pasangan: satu nilai per atribut, atribut milik konfigurasi induk.
        const terpakai = new Map<number, string>();
        const pasanganKode: [string, string][] = [];
        for (const item of v.nilai) {
          const n = nilaiById.get(item.idInvNilaiAtribut);
          if (!n || n.idInvAtribut !== item.idInvAtribut) {
            throw DomainError.badRequest(
              `Pasangan atribut/nilai tidak cocok atau tidak ditemukan (atribut ${item.idInvAtribut}).`,
            );
          }
          const konfig = konfigById.get(item.idInvAtribut);
          if (!konfig) {
            throw DomainError.badRequest(
              `Atribut ${item.idInvAtribut} bukan bagian konfigurasi induk ini.`,
            );
          }
          if (terpakai.has(item.idInvAtribut)) {
            throw DomainError.badRequest(
              "Satu varian hanya boleh membawa satu nilai per atribut.",
            );
          }
          terpakai.set(item.idInvAtribut, n.nilai);
          pasanganKode.push([konfig.kodeAtribut, n.nilai]);
          pasanganNilai.push(item.idInvNilaiAtribut);
        }
        const kurang = wajibIds.filter((a) => !terpakai.has(a));
        if (kurang.length > 0) {
          throw DomainError.badRequest(
            `Atribut wajib induk belum semua punya nilai (atribut ${kurang.join(", ")}).`,
          );
        }

        // Kunci kanonik + keunikan kombinasi per induk (partial unique DB
        // sebagai pengaman kedua di balik cek app ini).
        kunciKombinasi = susunKunciKombinasi(pasanganKode);
        const sudahAda = await this.repo.cariVarianKombinasi(tx, induk.id, kunciKombinasi);
        if (sudahAda) {
          throw DomainError.conflict(
            `Kombinasi '${kunciKombinasi}' sudah ada untuk induk ini (INV-016).`,
            KODE_ERROR_INV.KOMBINASI_TIDAK_LENGKAP,
          );
        }
        // D-39/D-42 — harga kosong → warisi induk (induk kini produk penuh).
        hargaJualEfektif = input.hargaJual != null ? input.hargaJual.toFixed(4) : induk.hargaJual;
        hargaBiayaEfektif = input.hargaBiaya != null ? input.hargaBiaya.toFixed(4) : induk.hargaBiaya;
      }
      const nilai: ProdukBaru = {
        entityId: newEntityId(),
        kodeProduk: input.kodeProduk,
        nama: input.nama,
        tipe: input.tipe as ProdukRow["tipe"],
        idInvKategoriProduk: input.idInvKategoriProduk,
        idInvUnitUkur: input.idInvUnitUkur,
        idInvProdukInduk: input.varian?.idInvProdukInduk ?? null,
        kunciKombinasi,
        jejakStok: input.jejakStok,
        barcode: input.barcode ?? null,
        hargaJual: hargaJualEfektif,
        hargaBiaya: hargaBiayaEfektif,
        stokMinimum: input.stokMinimum,
        stokMaksimum: input.stokMaksimum ?? null,
        reorderAktif: input.reorderAktif,
        adalahIndukVarian: input.adalahIndukVarian,
        beratGram: input.beratGram ?? null,
        volumeCm3: input.volumeCm3 ?? null,
        keterangan: input.keterangan ?? null,
        status: input.status as ProdukRow["status"],
      };
      const row = await this.repo.insertProduk(tx, nilai);
      if (kunciKombinasi != null && pasanganNilai.length > 0) {
        // Junction varian ↔ nilai atribut (junction murni — D-20).
        await this.repo.insertAtributVarian(
          tx,
          pasanganNilai.map((idInvNilaiAtribut) => ({
            idInvProduk: row.id,
            idInvNilaiAtribut,
          })),
        );
      }
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_produk",
          entityId: String(row.id),
          action: "create",
          afterValue: {
            sku: row.kodeProduk,
            nama: row.nama,
            tipe: row.tipe,
            ...(kunciKombinasi != null ? { kunci_kombinasi: kunciKombinasi, varian: true } : {}),
          },
          actor: {
            idCoreUsers: ctx.actor?.id ?? null,
            actorName: ctx.actor?.username ?? "system",
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
          },
        },
      ]);
      const { kategori, unit, induk } = await this.repo.muatReferensi(this.db);
      return produkToView(row, 0, [], kategori, unit, induk);
    });
  }

  /** Ubah produk — SKU tidak boleh berubah (schema omit); versi wajib cocok. */
  async update(
    idRaw: string,
    input: {
      nama?: string;
      tipe?: string;
      idInvKategoriProduk?: number;
      idInvUnitUkur?: number;
      jejakStok?: boolean;
      barcode?: string | null;
      hargaJual?: number | null;
      hargaBiaya?: number | null;
      stokMinimum?: number;
      stokMaksimum?: number | null;
      reorderAktif?: boolean;
      /** Template induk varian (D-17) — varian tidak boleh jadi induk. */
      adalahIndukVarian?: boolean;
      beratGram?: number | null;
      volumeCm3?: number | null;
      keterangan?: string | null;
      status?: string;
      version: number;
    },
    ctx: MutationContext,
  ): Promise<ProdukView> {
    const id = Number(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertHidup(tx, id);
      if (row.version !== input.version) {
        throw DomainError.conflict(
          `Versi produk tidak cocok (server ${row.version}, kirim ${input.version}).`,
          KODE_ERROR_INV.VERSI_BENTROK,
        );
      }
      // D-17 — penanda induk varian: varian tidak boleh jadi induk; induk
      // yang masih punya varian hidup tidak boleh lepas dari perannya (D-21).
      if (input.adalahIndukVarian === true && row.idInvProdukInduk != null) {
        throw DomainError.badRequest(
          "Varian tidak bisa jadi induk varian — produk ini punya induk (D-17/D-39).",
        );
      }
      if (input.adalahIndukVarian === false && row.adalahIndukVarian) {
        const jumlahVarian = await this.repo.hitungVarianHidup(tx, id);
        if (jumlahVarian > 0) {
          throw DomainError.conflict(
            "Induk masih punya varian hidup — hapus varian dulu sebelum melepas penanda induk (D-21).",
            KODE_ERROR_INV.HAPUS_DIBLOKIR,
          );
        }
      }
      // D-39/D-42 — varian tidak boleh lepas dari induknya: kategori/unit
      // wajib tetap = induk; tipe & jejak stok wajib tetap BARANG/true.
      if (row.idInvProdukInduk != null) {
        const induk = await this.repo.findHidupById(tx, row.idInvProdukInduk);
        if (!induk) {
          throw DomainError.notFound(
            `Induk varian id ${row.idInvProdukInduk} tidak ditemukan.`,
            KODE_ERROR_INV.TIDAK_DITEMUKAN,
          );
        }
        if (input.idInvKategoriProduk != null && input.idInvKategoriProduk !== induk.idInvKategoriProduk) {
          throw DomainError.badRequest(
            "Kategori varian mengikuti induk — tidak bisa diubah terpisah (D-39).",
          );
        }
        if (input.idInvUnitUkur != null && input.idInvUnitUkur !== induk.idInvUnitUkur) {
          throw DomainError.badRequest(
            "Unit varian mengikuti induk — tidak bisa diubah terpisah (D-39).",
          );
        }
        if (input.tipe != null && input.tipe !== "BARANG") {
          throw DomainError.badRequest("Varian selalu BARANG (D-39).");
        }
        if (input.jejakStok === false) {
          throw DomainError.badRequest("Varian selalu menjejak stok (D-39).");
        }
      }
      if (input.barcode != null && input.barcode !== "" && input.barcode !== row.barcode) {
        await this.repo.assertBarcodeBebas(tx, input.barcode, id);
      }
      // Optimistic locking atomik (STD-07): predicate version di WHERE —
      // update konkuren yang kalah balapan → 0 baris → 409 INV-017.
      const set: ProdukUbahSet = {
        nama: input.nama ?? row.nama,
        tipe: (input.tipe ?? row.tipe) as ProdukRow["tipe"],
        idInvKategoriProduk: input.idInvKategoriProduk ?? row.idInvKategoriProduk,
        idInvUnitUkur: input.idInvUnitUkur ?? row.idInvUnitUkur,
        jejakStok: input.jejakStok ?? row.jejakStok,
        barcode: input.barcode !== undefined ? (input.barcode || null) : row.barcode,
        hargaJual:
          input.hargaJual !== undefined
            ? input.hargaJual != null
              ? input.hargaJual.toFixed(4)
              : null
            : row.hargaJual,
        hargaBiaya:
          input.hargaBiaya !== undefined
            ? input.hargaBiaya != null
              ? input.hargaBiaya.toFixed(4)
              : null
            : row.hargaBiaya,
        stokMinimum: input.stokMinimum ?? row.stokMinimum,
        stokMaksimum: input.stokMaksimum !== undefined ? input.stokMaksimum : row.stokMaksimum,
        reorderAktif: input.reorderAktif ?? row.reorderAktif,
        adalahIndukVarian: input.adalahIndukVarian ?? row.adalahIndukVarian,
        beratGram: input.beratGram !== undefined ? input.beratGram : row.beratGram,
        volumeCm3: input.volumeCm3 !== undefined ? input.volumeCm3 : row.volumeCm3,
        keterangan: input.keterangan !== undefined ? input.keterangan : row.keterangan,
        status: (input.status ?? row.status) as ProdukRow["status"],
        version: row.version + 1,
        updatedAt: new Date(),
      };
      const updated = await this.repo.updateSetVersiHidup(tx, id, set, input.version);
      if (!updated) {
        throw DomainError.conflict(
          `Versi produk tidak cocok (server ${row.version}, kirim ${input.version}).`,
          KODE_ERROR_INV.VERSI_BENTROK,
        );
      }
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_produk",
          entityId: String(id),
          action: "update",
          beforeValue: { sku: row.kodeProduk, version: row.version },
          afterValue: { sku: updated.kodeProduk, version: updated.version },
          actor: {
            idCoreUsers: ctx.actor?.id ?? null,
            actorName: ctx.actor?.username ?? "system",
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
          },
        },
      ]);
      const saldoOnHand = await this.repo.jumlahSaldoOnHand(tx, id);
      const atributMap = await this.repo.muatAtribut(this.db, [id]);
      const { kategori, unit, induk } = await this.repo.muatReferensi(this.db);
      return produkToView(
        updated,
        saldoOnHand,
        atributMap.get(id) ?? [],
        kategori,
        unit,
        induk,
      );
    });
  }

  /** Hapus lunak — blokir bila pernah dirujuk gerakan/lot (INV-002). */
  async remove(idRaw: string, ctx: MutationContext): Promise<{ ok: true }> {
    const id = Number(idRaw);
    await this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertHidup(tx, id);
      const gerakan = await this.repo.hitungGerakanHidup(tx, id);
      const lot = await this.repo.hitungLotHidup(tx, id);
      if (gerakan > 0 || lot > 0) {
        throw DomainError.conflict(
          "Produk pernah dirujuk gerakan/lot — tidak bisa dihapus, gunakan status NONAKTIF.",
          KODE_ERROR_INV.HAPUS_DIBLOKIR,
        );
      }
      await this.repo.softDeleteHidupById(tx, id, {
        deletedAt: new Date(),
        updatedAt: new Date(),
      });
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_produk",
          entityId: String(id),
          action: "delete",
          beforeValue: { sku: row.kodeProduk },
          severity: "warning",
          actor: {
            idCoreUsers: ctx.actor?.id ?? null,
            actorName: ctx.actor?.username ?? "system",
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
          },
        },
      ]);
    });
    return { ok: true };
  }
}
