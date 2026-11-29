/**
 * Service Produk Induk (patch 06 — hierarki mandiri, D-42).
 *
 * PERUBAHAN PATCH 06: induk bukan lagi tabel template terpisah — induk adalah
 * BARIS `inv_produk` sendiri (`adalah_induk_varian = true`,
 * `id_inv_produk_induk` NULL), dan varian tetap baris `inv_produk` yang
 * menunjuk parent-nya lewat `id_inv_produk_induk` (self-FK RESTRICT).
 * Konsekuensi pewarisan: induk punya harga/stok/berat sendiri sehingga varian
 * bisa mewarisi SEMUA field induk sebagai default (kustomisasi di form produk).
 *
 * Aturan (warisan patch 03):
 *  - PUT :id/atribut — REPLACE baris LINE `inv_produk_varian_konfig` satu UoW;
 *  - POST :id/varian — buat varian dengan `kunci_kombinasi` kanonik via
 *    `susunKunciKombinasi` (D-19); satu nilai per atribut wajib & kombinasi
 *    unik → 409 INV-016; varian MEWARISI kategori/unit/harga/stok-min induk;
 *  - hapus induk diblokir selama masih punya varian hidup (D-21, INV-002);
 *  - ubah kategori/unit induk diblokir selama masih punya varian (D-39).
 *
 * SLIM — semua query via ProdukIndukRepository
 * (`@/modules/inv/repositories/master/produk-induk.repository`, executor
 * `Db | Tx` diteruskan apa adanya: baca non-tx `this.db`, dalam UoW `tx`).
 * Service tinggal orkestrasi: validasi domain (REPLACE LINE, kombinasi
 * varian D-19/D-39/D-42), `uow.withTransaction`, audit, entityId
 * (`newEntityId`), bump versi (STD-07). Mapper baris → view =
 * `produkIndukToView` dari repo.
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
  type ProdukIndukView,
} from "@nexierp/schemas";

import type { MutationContext } from "@/modules/inv/shared/inv.views";
import {
  ProdukIndukRepository,
  produkIndukToView,
  type ProdukBaru,
  type ProdukRow,
} from "@/modules/inv/repositories/master/produk-induk.repository";

@Injectable()
export class ProdukIndukService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly repo: ProdukIndukRepository,
  ) {}

  /* -------------------------------------------------------------- */
  /* Baca                                                            */
  /* -------------------------------------------------------------- */

  /** Daftar induk (produk template) — paginated + search + jumlah varian. */
  async list(query: unknown) {
    return this.repo.list(this.db, query);
  }

  /** Detail induk — 404 INV-018. */
  async get(idRaw: string): Promise<ProdukIndukView> {
    return this.repo.get(this.db, Number(idRaw));
  }

  /* -------------------------------------------------------------- */
  /* Tulis                                                           */
  /* -------------------------------------------------------------- */

  /** Buat induk = buat baris `inv_produk` template + tandai induk. */
  async create(
    input: {
      kode: string;
      nama: string;
      deskripsi?: string | null;
      idInvKategoriProduk: number;
      idInvUnitUkur: number;
      status: string;
    },
    ctx: MutationContext,
  ): Promise<ProdukIndukView> {
    return this.uow.withTransaction(async (tx) => {
      await this.repo.assertKodeIndukBebas(tx, input.kode);
      const nilai: ProdukBaru = {
        entityId: newEntityId(),
        kodeProduk: input.kode,
        nama: input.nama,
        tipe: "BARANG",
        idInvKategoriProduk: input.idInvKategoriProduk,
        idInvUnitUkur: input.idInvUnitUkur,
        jejakStok: true,
        keterangan: input.deskripsi ?? null,
        status: input.status as ProdukRow["status"],
        adalahIndukVarian: true,
      };
      const row = await this.repo.insertProduk(tx, nilai);
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_produk_induk",
          entityId: String(row.id),
          action: "create",
          afterValue: { kode: row.kodeProduk, nama: row.nama },
          actor: {
            idCoreUsers: ctx.actor?.id ?? null,
            actorName: ctx.actor?.username ?? "system",
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
          },
        },
      ]);
      return produkIndukToView(row, 0, [], new Map(), new Map());
    });
  }

  /** Ubah induk — versi wajib cocok; kategori/unit terkunci selama punya varian. */
  async update(
    idRaw: string,
    input: {
      nama?: string;
      deskripsi?: string | null;
      idInvKategoriProduk?: number;
      idInvUnitUkur?: number;
      status?: string;
      version: number;
    },
    ctx: MutationContext,
  ): Promise<ProdukIndukView> {
    const id = Number(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertInduk(this.db, id);
      if (row.version !== input.version) {
        throw DomainError.conflict(
          `Versi induk tidak cocok (server ${row.version}, kirim ${input.version}).`,
          KODE_ERROR_INV.VERSI_BENTROK,
        );
      }
      const punyaVarian = (await this.repo.hitungVarianHidup(tx, id)) > 0;
      if (punyaVarian && input.idInvKategoriProduk != null && input.idInvKategoriProduk !== row.idInvKategoriProduk) {
        throw DomainError.badRequest(
          "Kategori induk terkunci selama punya varian hidup — varian mewarisi kategori induk (D-39).",
        );
      }
      if (punyaVarian && input.idInvUnitUkur != null && input.idInvUnitUkur !== row.idInvUnitUkur) {
        throw DomainError.badRequest(
          "Unit induk terkunci selama punya varian hidup — varian mewarisi unit induk (D-39).",
        );
      }
      // Optimistic locking atomik (STD-07): predicate version di WHERE —
      // update konkuren yang kalah balapan → 0 baris → 409 INV-017.
      const set = {
        nama: input.nama ?? row.nama,
        keterangan: input.deskripsi !== undefined ? input.deskripsi : row.keterangan,
        idInvKategoriProduk: input.idInvKategoriProduk ?? row.idInvKategoriProduk,
        idInvUnitUkur: input.idInvUnitUkur ?? row.idInvUnitUkur,
        status: (input.status ?? row.status) as ProdukRow["status"],
        version: row.version + 1,
        updatedAt: new Date(),
      };
      const updated = await this.repo.updateSetVersiHidup(tx, id, set, input.version);
      if (!updated) {
        throw DomainError.conflict(
          `Versi induk tidak cocok (server ${row.version}, kirim ${input.version}).`,
          KODE_ERROR_INV.VERSI_BENTROK,
        );
      }
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_produk_induk",
          entityId: String(id),
          action: "update",
          afterValue: { kode: updated.kodeProduk, version: updated.version },
          actor: {
            idCoreUsers: ctx.actor?.id ?? null,
            actorName: ctx.actor?.username ?? "system",
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
          },
        },
      ]);
      const [varianMap, atributMap] = await Promise.all([
        this.repo.hitungVarianMap(this.db, [id]),
        this.repo.muatKonfigurasiAtribut(this.db, [id]),
      ]);
      return produkIndukToView(
        updated,
        varianMap.get(id) ?? 0,
        atributMap.get(id) ?? [],
        new Map([[updated.idInvKategoriProduk, ""]]),
        new Map([[updated.idInvUnitUkur, ""]]),
      );
    });
  }

  /** Hapus lunak — blokir selama masih punya varian hidup (D-21). */
  async remove(idRaw: string, ctx: MutationContext): Promise<{ ok: true }> {
    const id = Number(idRaw);
    await this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertInduk(this.db, id);
      const jumlahVarian = await this.repo.hitungVarianHidup(tx, id);
      if (jumlahVarian > 0) {
        throw DomainError.conflict(
          "Induk masih punya varian hidup — hapus varian dulu (D-21).",
          KODE_ERROR_INV.HAPUS_DIBLOKIR,
        );
      }
      await this.repo.softDeleteHidupById(tx, id, {
        deletedAt: new Date(),
        updatedAt: new Date(),
        adalahIndukVarian: false,
      });
      await this.repo.softDeleteKonfigHidupByProduk(tx, id, {
        deletedAt: new Date(),
        updatedAt: new Date(),
      });
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_produk_induk",
          entityId: String(id),
          action: "delete",
          beforeValue: { kode: row.kodeProduk },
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

  /**
   * REPLACE konfigurasi atribut induk (LINE) — satu UoW: hapus baris hidup
   * lama (soft delete), sisipkan baris baru sesuai payload.
   */
  async replaceAtribut(
    idRaw: string,
    input: {
      items: { idInvAtribut: number; wajib: boolean; urutan: number }[];
      version: number;
    },
    ctx: MutationContext,
  ): Promise<ProdukIndukView> {
    const id = Number(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const row = await this.repo.assertInduk(this.db, id);
      if (row.version !== input.version) {
        throw DomainError.conflict(
          `Versi induk tidak cocok (server ${row.version}, kirim ${input.version}).`,
          KODE_ERROR_INV.VERSI_BENTROK,
        );
      }
      // Atribut yang dirujuk wajib hidup.
      const atributIds = [...new Set(input.items.map((i) => i.idInvAtribut))];
      if (atributIds.length > 0) {
        const ada = await this.repo.listAtributHidupByIds(tx, atributIds);
        if (ada.length !== atributIds.length) {
          throw DomainError.notFound(
            "Ada atribut konfigurasi yang tidak ditemukan.",
            KODE_ERROR_INV.TIDAK_DITEMUKAN,
          );
        }
      }
      // Soft delete baris lama + sisip baris baru (satu transaksi).
      const lama = await this.repo.listIdKonfigHidup(tx, id);
      if (lama.length > 0) {
        await this.repo.softDeleteKonfigHidupByProduk(tx, id, {
          deletedAt: new Date(),
          updatedAt: new Date(),
        });
      }
      if (input.items.length > 0) {
        await this.repo.insertKonfigBanyak(
          tx,
          input.items.map((i) => ({
            entityId: newEntityId(),
            idInvProduk: id,
            idInvAtribut: i.idInvAtribut,
            wajib: i.wajib,
            urutan: i.urutan,
          })),
        );
      }
      // Optimistic locking atomik (STD-07): predicate version di WHERE —
      // REPLACE konfigurasi yang kalah balapan → 0 baris → 409 INV-017.
      const updated = await this.repo.updateSetVersi(
        tx,
        id,
        { version: row.version + 1, updatedAt: new Date() },
        input.version,
      );
      if (!updated) {
        throw DomainError.conflict(
          `Versi induk tidak cocok (server ${row.version}, kirim ${input.version}).`,
          KODE_ERROR_INV.VERSI_BENTROK,
        );
      }
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_produk_induk_atribut",
          entityId: String(id),
          action: "replace",
          beforeValue: { jumlah: lama.length },
          afterValue: { jumlah: input.items.length, version: updated.version },
          actor: {
            idCoreUsers: ctx.actor?.id ?? null,
            actorName: ctx.actor?.username ?? "system",
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
          },
        },
      ]);
      const [varianMap, atributMap, kategoriMap, unitMap] = await Promise.all([
        this.repo.hitungVarianMap(this.db, [id]),
        this.repo.muatKonfigurasiAtribut(this.db, [id]),
        this.repo.petaKategori(this.db),
        this.repo.petaUnit(this.db),
      ]);
      return produkIndukToView(
        updated,
        varianMap.get(id) ?? 0,
        atributMap.get(id) ?? [],
        kategoriMap,
        unitMap,
      );
    });
  }

  /**
   * Generate varian dari kombinasi nilai atribut PILIHAN induk — SATU panggilan
   * = SATU kombinasi. Varian MEWARISI induk (baris `inv_produk`): kategori,
   * unit, harga jual/biaya (bila input tak diberi), stok minimum, reorder.
   * Kunci kombinasi kanonik (D-19); kombinasi unik → 409 INV-016.
   */
  async generateVarian(
    idRaw: string,
    input: {
      kombinasi: { idInvAtribut: number; idInvNilaiAtribut: number }[];
      hargaJual?: number | null;
      hargaBiaya?: number | null;
    },
    ctx: MutationContext,
  ): Promise<{ dibuat: { id: number; kodeProduk: string; kunciKombinasi: string }[] }> {
    const id = Number(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const induk = await this.repo.assertInduk(this.db, id);
      const konfigurasi = (await this.repo.muatKonfigurasiAtribut(this.db, [id])).get(id) ?? [];
      const atributWajibIds = konfigurasi.filter((k) => k.wajib).map((k) => k.idInvAtribut);
      const kodeById = new Map(konfigurasi.map((k) => [k.idInvAtribut, k.kodeAtribut]));

      // Muat nilai atribut yang dirujuk (hidup).
      const nilaiIds = [...new Set(input.kombinasi.map((k) => k.idInvNilaiAtribut))];
      const nilaiRows = await this.repo.listNilaiAtributHidup(tx, nilaiIds);
      const nilaiById = new Map(nilaiRows.map((r) => [r.id, r]));

      // Validasi pasangan + kelengkapan kombinasi.
      const terpakai = new Map<number, string>(); // atributId → nilai
      const pasanganKode: [string, string][] = [];
      for (const item of input.kombinasi) {
        const n = nilaiById.get(item.idInvNilaiAtribut);
        if (!n || n.idInvAtribut !== item.idInvAtribut) {
          throw DomainError.badRequest(
            "Pasangan atribut/nilai tidak cocok atau tidak ditemukan (INV-016).",
            KODE_ERROR_INV.KOMBINASI_TIDAK_LENGKAP,
          );
        }
        if (terpakai.has(item.idInvAtribut)) {
          throw DomainError.conflict(
            "Satu kombinasi hanya boleh memuat satu nilai per atribut (INV-016).",
            KODE_ERROR_INV.KOMBINASI_TIDAK_LENGKAP,
          );
        }
        terpakai.set(item.idInvAtribut, n.nilai);
        pasanganKode.push([kodeById.get(item.idInvAtribut) ?? String(item.idInvAtribut), n.nilai]);
      }
      const kurang = atributWajibIds.filter((a) => !terpakai.has(a));
      if (kurang.length > 0) {
        throw DomainError.conflict(
          "Kombinasi tidak lengkap — atribut wajib induk belum semua punya nilai (INV-016).",
          KODE_ERROR_INV.KOMBINASI_TIDAK_LENGKAP,
        );
      }

      // Kombinasi unik per induk — cek payload kunci vs DB (hidup).
      const kunci = susunKunciKombinasi(pasanganKode);
      const sudahAda = await this.repo.cariVarianKombinasi(tx, id, kunci);
      if (sudahAda) {
        throw DomainError.conflict(
          `Kombinasi '${kunci}' sudah ada untuk induk ini (INV-016).`,
          KODE_ERROR_INV.KOMBINASI_TIDAK_LENGKAP,
        );
      }

      // Buat varian inv_produk (SKU = induk + nilai gabungan) + junction nilai.
      // PEWARISAN (patch 06 — induk = produk penuh): harga/stok-min/reorder
      // diambil dari induk bila payload tidak menentukan (kustomisasi di form).
      const nilaiTeks = input.kombinasi
        .map((v) => nilaiById.get(v.idInvNilaiAtribut)?.nilai ?? "")
        .join("-")
        .toUpperCase();
      const sku = `${induk.kodeProduk}-${nilaiTeks}`
        .replace(/[^A-Za-z0-9_.-]/g, "")
        .slice(0, 50);
      await this.repo.assertSkuVarianBebas(tx, sku);
      const nilai: ProdukBaru = {
        entityId: newEntityId(),
        kodeProduk: sku,
        nama: `${induk.nama} — ${nilaiTeks}`,
        tipe: "BARANG",
        idInvKategoriProduk: induk.idInvKategoriProduk,
        idInvUnitUkur: induk.idInvUnitUkur,
        idInvProdukInduk: id,
        kunciKombinasi: kunci,
        jejakStok: true,
        hargaJual:
          input.hargaJual != null
            ? input.hargaJual.toFixed(4)
            : induk.hargaJual,
        hargaBiaya:
          input.hargaBiaya != null
            ? input.hargaBiaya.toFixed(4)
            : induk.hargaBiaya,
        stokMinimum: induk.stokMinimum,
        reorderAktif: induk.reorderAktif,
      };
      const varian = await this.repo.insertVarian(tx, nilai);
      await this.repo.insertAtributVarian(
        tx,
        input.kombinasi.map((v) => ({
          idInvProduk: varian.id,
          idInvNilaiAtribut: v.idInvNilaiAtribut,
        })),
      );
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_produk_induk_varian",
          entityId: String(id),
          action: "generate",
          afterValue: { sku: varian.kodeProduk, kunci_kombinasi: kunci },
          actor: {
            idCoreUsers: ctx.actor?.id ?? null,
            actorName: ctx.actor?.username ?? "system",
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
          },
        },
      ]);
      return { dibuat: [{ id: varian.id, kodeProduk: varian.kodeProduk, kunciKombinasi: kunci }] };
    });
  }
}
