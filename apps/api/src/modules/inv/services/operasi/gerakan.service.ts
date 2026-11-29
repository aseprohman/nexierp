/**
 * Service Gerakan Stok (INV-F04/F05/F06/F12) — satu-satunya jalur perubahan
 * saldo (INV-BR03). PATCH 09: tabel pecah HEADER-DETAIL —
 *  - `inv_gerakan_header` [TRANSAKSI]: nomor (UNIQUE global), jenis, STATUS
 *    dokumen, langkah/total (D-25), reservasi (D-29), tanggal jadwal/selesai
 *    dokumen, jenis_sumber, pelaksana, alasan, lokasi (NULLABLE — D-48,
 *    PENYESUAIAN memakai lokasi per baris), + kolom approval (penyusun/
 *    penyetuju — langsung ada);
 *  - `inv_gerakan_stok` [LINE]: produk/lot/unit/qty/nilai + `tanggal_selesai`
 *    & `entity_id_sumber` PER BARIS (D-50) + override lokasi nullable.
 * Kontrak wire `GerakanStokView` TETAP flat (D-51) — FE & kontrak M01/M11/M28
 * (POST per baris dengan nomor/jenis/lokasi) tidak berubah: server
 * find-or-create header per nomor, validasi satu-header-satu-jenis (mismatch
 * = 400); baris menempel ke header yang sama.
 *
 * Aturan utama yang dipertahankan:
 *  - nomor dokumen via NumberingService per jenis (RCV/DLV/TRF/PRD/SCR/ADJ +
 *    `{MMyy}` — INV-BR01, STD-08);
 *  - pasangan lokasi sumber–tujuan wajib sah menurut PASANGAN_LOKASI_SAH →
 *    400 GERAKAN_TIDAK_SAH (INV-003);
 *  - keluar dengan saldo kurang → MENUNGGU_STOK, cukup → TERJADWAL;
 *  - konfirmasi: SEBAGIAN/SELESAI (status dokumen di-derive); lot wajib per
 *    kategori (INV-007); kedaluwarsa CFG-INV-02 (INV-008); serial unik
 *    (INV-009); cek saldo sumber (INV-010);
 *  - finalisasi SELESAI = SATU UoW: recompute inv_saldo_stok + audit + outbox
 *    M16/M02/M04 + reorder CFG-INV-10 (M27);
 *  - batal dokumen (alasan wajib, STD-06) hanya dari status terbuka → recompute.
 *
 * Gelombang 3 (SLIM): SEMUA query/rawSQL/schema Drizzle pindah ke
 * GerakanRepository (`repositories/operasi/gerakan.repository.ts`) — service
 * murni ORKESTRASI: validasi domain → uow.withTransaction → repo (non-tx
 * `this.repo.x(this.db, …)`, tx `this.repo.x(tx, …)`) + audit + outbox
 * M16/M02/M04 + numbering + config CFG-INV-02/05/10 + valuasi + recompute.
 * Nilai insert/update dibangun di sini; kode/pesan error INV-0xx persis.
 */
import { Inject, Injectable } from "@nestjs/common";

import { AuditService } from "@/core/audit";
import { ModuleConfigService } from "@/core/config";
import { DB } from "@/core/database/database-tokens";
import { DomainError } from "@/core/common";
import { UnitOfWork, type Db, type Tx } from "@/core/database/unit-of-work";
import { OutboxService } from "@/core/outbox";
import { newEntityId, NumberingService } from "@/core/numbering";
import {
  ARAH_GERAKAN,
  JENIS_GERAKAN_MASUK,
  KODE_ERROR_INV,
  PASANGAN_LOKASI_SAH,
  type GerakanStokView,
  type JenisGerakan,
  type StatusGerakan,
} from "@nexierp/schemas";

import { JENIS_KELUAR_PINDAH, PREFIX_JENIS, STATUS_TERBUKA } from "@/modules/inv/domain/gerakan-rules";
import {
  hitungRataRataBergerak,
  konsumsiLapisanFifo,
  nilaiPersatuanFifo,
} from "@/modules/inv/domain/valuasi";
import {
  GerakanRepository,
  type DetailRow,
  type HeaderRow,
} from "@/modules/inv/repositories/operasi/gerakan.repository";
import { recomputeSaldoStok } from "@/modules/inv/repositories/stok/recompute-saldo.repository";
import type { MutationContext } from "@/modules/inv/shared/inv.views";

@Injectable()
export class GerakanService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly numbering: NumberingService,
    private readonly outbox: OutboxService,
    private readonly config: ModuleConfigService,
    private readonly repo: GerakanRepository,
  ) {}

  /* -------------------------------------------------------------- */
  /* Baca                                                            */
  /* -------------------------------------------------------------- */

  /** Daftar gerakan — filter jenis/status/produk/gudang + search nomor. */
  async list(query: unknown) {
    return this.repo.list(this.db, query);
  }

  /** Detail gerakan — 404 INV-018. */
  async get(idRaw: string): Promise<GerakanStokView> {
    const id = Number(idRaw);
    const map = await this.repo.muatView(this.db, [id]);
    const view = map.get(id);
    if (!view) {
      throw DomainError.notFound(
        `Gerakan id ${idRaw} tidak ditemukan.`,
        KODE_ERROR_INV.TIDAK_DITEMUKAN,
      );
    }
    return view;
  }

  /* -------------------------------------------------------------- */
  /* Buat                                                            */
  /* -------------------------------------------------------------- */

  /**
   * Buat gerakan manual/kontrak — nomor via penomoran; pasangan lokasi
   * divalidasi PASANGAN_LOKASI_SAH; arah keluar dengan saldo kurang →
   * MENUNGGU_STOK. PATCH 09: satu panggilan = HEADER baru + SATU detail
   * (kontrak lama kirim baris per baris — setiap POST dokumennya sendiri;
   * baris lanjutan satu nomor tidak ada di jalur API).
   * entity_id_sumber header & baris = nomor dokumen (tidak pernah NULL;
   * baris memakai kontrak key bila input mengirimnya).
   */
  async create(
    input: {
      jenis: JenisGerakan;
      idInvProduk: number;
      idInvLotSerial?: number | null;
      idInvUnitUkur: number;
      qtyDiminta: number;
      idLokasiSumber: number;
      idLokasiTujuan: number;
      tanggalJadwal?: string | null;
      jenisSumber: string;
      entityIdSumber?: string | null;
      status: "DRAFT" | "TERJADWAL" | "MENUNGGU_STOK";
    },
    ctx: MutationContext,
  ): Promise<GerakanStokView> {
    return this.uow.withTransaction(async (tx) => {
      // Produk harus ada & menjejak stok (jasa tidak punya gerakan).
      const produk = await this.repo.assertProduk(tx, input.idInvProduk);
      if (!produk.jejakStok) {
        throw DomainError.badRequest(
          "Produk tidak menjejak stok (jasa) — tidak boleh punya gerakan (INV-003).",
          KODE_ERROR_INV.GERAKAN_TIDAK_SAH,
        );
      }

      // Lokasi sumber & tujuan harus ada dan pasangannya sah (INV-BR03).
      const lokasi = await this.repo.muatLokasiStok(
        tx,
        [input.idLokasiSumber, input.idLokasiTujuan],
      );
      const sumber = lokasi.find((l) => l.id === input.idLokasiSumber);
      const tujuan = lokasi.find((l) => l.id === input.idLokasiTujuan);
      if (!sumber || !tujuan) {
        throw DomainError.badRequest(
          "Lokasi sumber/tujuan tidak ditemukan (INV-003).",
          KODE_ERROR_INV.GERAKAN_TIDAK_SAH,
        );
      }
      this.assertPasanganSah(input.jenis, sumber.jenis, tujuan.jenis);

      // Status efektif: DRAFT mengikuti pembuat; selain itu cek ATP keluar.
      let status: StatusGerakan = input.status;
      if (status !== "DRAFT" && !JENIS_GERAKAN_MASUK.includes(input.jenis)) {
        const cukup = await this.repo.saldoCukup(
          tx,
          input.idLokasiSumber,
          input.idInvProduk,
          input.idInvLotSerial ?? null,
          input.qtyDiminta,
        );
        status = cukup ? "TERJADWAL" : "MENUNGGU_STOK";
      }

      // Nomor dokumen — anti-race (STD-08) per jenis.
      const nomor = await this.numbering.next(tx, "inventory", input.jenis, {
        prefix: PREFIX_JENIS[input.jenis],
        padding: 4,
      });

      const tanggalJadwal = input.tanggalJadwal ? new Date(input.tanggalJadwal) : new Date();
      const header = await this.repo.insertHeader(tx, {
        entityId: newEntityId(),
        nomorDokumen: nomor,
        jenis: input.jenis,
        status,
        langkah: 1,
        totalLangkah: 1,
        tanggalJadwal,
        jenisSumber: input.jenisSumber,
        // entity_id_sumber header = nomor dokumen gerakan (keputusan 2026-11-28 — tidak pernah NULL).
        entityIdSumber: nomor,
        idCoreUsers: ctx.actor?.id && ctx.actor.id > 0 ? ctx.actor.id : null,
        idCoreUsersPenyusun: ctx.actor?.id && ctx.actor.id > 0 ? ctx.actor.id : null,
        idLokasiSumber: input.idLokasiSumber,
        idLokasiTujuan: input.idLokasiTujuan,
      });

      const row = await this.repo.insertDetail(tx, {
        entityId: newEntityId(),
        idInvGerakanHeader: header.id,
        idInvProduk: produk.id,
        idInvLotSerial: input.idInvLotSerial ?? null,
        idInvUnitUkur: input.idInvUnitUkur,
        qtyDiminta: input.qtyDiminta,
        qtySelesai: 0,
        // D-48: lokasi hidup di header — detail override NULL.
        idLokasiSumber: null,
        idLokasiTujuan: null,
        // kunci baris = kontrak key bila dikirim; fallback nomor dokumen (satu panggilan = satu detail — PATCH 09).
        entityIdSumber: input.entityIdSumber ?? nomor,
      });

      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_gerakan_stok",
          entityId: String(row.id),
          action: "create",
          afterValue: {
            nomor: header.nomorDokumen,
            jenis: header.jenis,
            status: header.status,
            qty: row.qtyDiminta,
          },
          actor: {
            idCoreUsers: ctx.actor?.id ?? null,
            actorName: ctx.actor?.username ?? "system",
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
          },
        },
      ]);

      const map = await this.repo.muatView(tx, [row.id]);
      return map.get(row.id)!;
    });
  }

  /* -------------------------------------------------------------- */
  /* Konfirmasi                                                      */
  /* -------------------------------------------------------------- */

  /**
   * Konfirmasi eksekusi gerakan — parsial → SEBAGIAN; tuntas → SELESAI +
   * tanggal_selesai (baris & dokumen) + nilai snapshot; saldo recompute +
   * event outbox satu UoW; STATUS DOKUMEN di-derive dari progres baris.
   *
   * Patch 04 (satu UoW yang sama):
   *  - guard langkah (D-25): konfirmasi ditolak bila belum di langkah akhir
   *    (`total_langkah > langkah` di header) → 409 INV-019;
   *  - FEFO paksa (D-31): kategori LOT/SERIAL tanpa lot pada arah keluar →
   *    lot tertua bersaldo dipilih otomatis;
   *  - valuasi bermetode (D-27/D-28): STANDAR perilaku lama; AVCO menulis
   *    balik harga_biaya produk (inbound) / memakai harga_biaya terkini
   *    (outbound); FIFO melahirkan lapisan (inbound) / mengonsumsi lapisan
   *    tertua (outbound) dengan fallback harga_biaya bila lapisan kurang;
   *  - backorder otomatis (CFG-INV-05): keluar/pindah parsial saat mode
   *    BACKORDER_OTOMATIS → dokumen sisa MENUNGGU_STOK dibuat satu UoW.
   */
  async konfirmasi(
    idRaw: string,
    input: { qtySelesai: number; idInvLotSerial?: number | null; nilaiPersatuan?: number | null },
    ctx: MutationContext,
  ): Promise<GerakanStokView> {
    const id = Number(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const { detail: row, header } = await this.repo.muatRowLengkap(tx, id);
      if (!STATUS_TERBUKA.includes(header.status)) {
        throw DomainError.conflict(
          `Gerakan ${header.nomorDokumen} sudah final (${header.status}) — tidak bisa dikonfirmasi (INV-012).`,
          KODE_ERROR_INV.GERAKAN_FINAL,
        );
      }

      // Guard langkah (D-25): konfirmasi stok hanya pada langkah terakhir.
      if (header.totalLangkah > header.langkah) {
        throw DomainError.conflict(
          `Gerakan ${header.nomorDokumen} masih di langkah ${header.langkah}/${header.totalLangkah} — majukan tahap picking sebelum konfirmasi (INV-019).`,
          KODE_ERROR_INV.LANGKAH_BELUM_SELESAI,
        );
      }

      // Produk + kategori (metode valuasi & pelacakan).
      const produkRow = await this.repo.muatProdukValuasi(tx, row.idInvProduk);
      const kategoriRow = await this.repo.muatKategoriValuasi(tx, produkRow!.kategoriId);
      const metode = kategoriRow?.metodeValuasi ?? "STANDAR";
      const hargaBiayaLama = produkRow?.hargaBiaya != null ? Number(produkRow.hargaBiaya) : null;
      // Patch 59 — nilai bawaan dari posting mutasi GR-PO (harga PO net per
      // satuan dasar, ditulis postingGerakan mutasi.service); NULL untuk
      // gerakan manual — perilaku valuasi manual tidak berubah. Hanya
      // STANDAR & AVCO biayaMasuk yang menjatuhkan ke nilai ini (alur FIFO
      // tidak disentuh).
      const nilaiBawaanPosting =
        row.nilaiPersatuan != null ? Number(row.nilaiPersatuan) : null;

      // Lokasi efektif baris (D-48): override baris ?? header.
      const lokasiSumber = row.idLokasiSumber ?? header.idLokasiSumber!;
      const lokasiTujuan = row.idLokasiTujuan ?? header.idLokasiTujuan!;

      // Lot: pakai payload atau yang sudah menempel; wajib utk kategori LOT/SERIAL.
      const arahKeluar = !JENIS_GERAKAN_MASUK.includes(header.jenis);
      let lotId = input.idInvLotSerial ?? row.idInvLotSerial;
      const wajibLot = kategoriRow?.pelacakan === "LOT" || kategoriRow?.pelacakan === "SERIAL";
      if (wajibLot && lotId == null && arahKeluar) {
        // FEFO paksa (D-31): pilih otomatis lot saldo tertua di lokasi sumber.
        lotId = await this.pilihLotFefo(tx, lokasiSumber, row.idInvProduk);
      }
      if (wajibLot && lotId == null) {
        throw DomainError.conflict(
          "Kategori produk wajib pelacakan lot/serial — pilih lot sebelum konfirmasi (INV-007).",
          KODE_ERROR_INV.LOT_WAJIB,
        );
      }
      if (lotId != null) {
        const lot = await this.repo.muatLotById(tx, lotId);
        if (!lot) {
          throw DomainError.notFound(
            `Lot id ${lotId} tidak ditemukan.`,
            KODE_ERROR_INV.TIDAK_DITEMUKAN,
          );
        }
        // Mode CFG-INV-02 BLOKIR → lot kedaluwarsa tidak boleh keluar (INV-008).
        const modeKedaluwarsa = (await this.config.getString("inventory", "CFG-INV-02", "NONAKTIF")) ?? "NONAKTIF";
        if (arahKeluar && modeKedaluwarsa === "BLOKIR" && lot.status === "KEDALUWARSA") {
          throw DomainError.conflict(
            `Lot ${lot.kode} kedaluwarsa — diblokir keluar pada mode blokir (INV-008).`,
            KODE_ERROR_INV.LOT_KEDALUWARSA,
          );
        }
        // Serial unik: satu unit serial tak boleh keluar dua kali (INV-009).
        if (arahKeluar && kategoriRow && kategoriRow.pelacakan === "SERIAL") {
          const dipakai = await this.repo.cariSerialTerpakai(tx, lotId, row.id);
          if (dipakai) {
            throw DomainError.conflict(
              "Serial sudah pernah dipakai pada gerakan keluar lain (INV-009).",
              KODE_ERROR_INV.SERIAL_SUDAH_TERPAKAI,
            );
          }
        }
      }

      // Cek saldo sumber utk arah keluar/pindah (INV-010) —
      // hanya pada jalur konfirmasi ke SELESAI (qty benar-benar keluar).
      if (arahKeluar) {
        const cukup = await this.repo.saldoCukup(
          tx,
          lokasiSumber,
          row.idInvProduk,
          lotId,
          input.qtySelesai,
        );
        if (!cukup) {
          throw DomainError.conflict(
            "Saldo sumber tidak cukup untuk qty konfirmasi (INV-010).",
            KODE_ERROR_INV.SALDO_TIDAK_CUKUP,
          );
        }
      }

      // Status efektif dari progres qty (§4.2).
      const tuntas = input.qtySelesai >= row.qtyDiminta;
      const sekarang = new Date();

      // ---------------------------------------------------------------
      // Valuasi bermetode (D-27/D-28) — hanya saat tuntas (snapshot final).
      // Arah masuk valuasi = PENERIMAAN atau PENYESUAIAN-plus (tujuan internal).
      // ---------------------------------------------------------------
      let nilaiSatuan: string | null = null;
      const fallbackAudit: Record<string, unknown>[] = [];
      if (tuntas) {
        let masuk = header.jenis === "PENERIMAAN";
        if (header.jenis === "PENYESUAIAN") {
          const jenisLok = await this.repo.muatJenisLokasi(tx, [lokasiSumber, lokasiTujuan]);
          masuk = jenisLok.find((l) => l.id === lokasiTujuan)?.jenis === "INTERNAL";
        }

        if (metode === "STANDAR") {
          // STANDAR — perilaku lama: payload menang, default harga_biaya.
          // Patch 59: fallback tengah = nilai bawaan dari posting mutasi
          // GR-PO (harga PO net per satuan dasar); NULL utk manual (tetap).
          nilaiSatuan =
            input.nilaiPersatuan != null
              ? input.nilaiPersatuan.toFixed(4)
              : nilaiBawaanPosting != null
                ? nilaiBawaanPosting.toFixed(4)
                : hargaBiayaLama != null
                  ? hargaBiayaLama.toFixed(4)
                  : null;
        } else if (metode === "AVCO") {
          if (masuk) {
            // Inbound: biaya masuk (payload ?? nilai bawaan GR-PO ?? harga_biaya)
            // menggeser rata-rata bergerak dari saldo on-hand tujuan; hasil
            // DITULIS BALIK ke harga_biaya produk (D-28). Gerakan dinilai
            // pada biaya masuknya.
            const biayaMasuk = input.nilaiPersatuan ?? nilaiBawaanPosting ?? hargaBiayaLama ?? 0;
            const saldoTujuan = await this.repo.saldoOnHandInternal(
              tx,
              lokasiTujuan,
              row.idInvProduk,
            );
            const avgBaru = hitungRataRataBergerak(
              saldoTujuan,
              hargaBiayaLama ?? biayaMasuk,
              input.qtySelesai,
              biayaMasuk,
            );
            await this.repo.updateProdukHargaBiaya(tx, row.idInvProduk, {
              hargaBiaya: avgBaru.toFixed(4),
              updatedAt: sekarang,
            });
            nilaiSatuan = biayaMasuk.toFixed(4);
          } else {
            // Outbound: nilai persatuan = harga_biaya terkini (rata-rata berjalan).
            nilaiSatuan =
              input.nilaiPersatuan != null
                ? input.nilaiPersatuan.toFixed(4)
                : hargaBiayaLama != null
                  ? hargaBiayaLama.toFixed(4)
                  : null;
          }
        } else {
          // FIFO (D-27).
          if (masuk) {
            const biayaMasuk = input.nilaiPersatuan ?? hargaBiayaLama ?? 0;
            await this.repo.insertLapisanBiaya(tx, {
              entityId: newEntityId(),
              idInvProduk: row.idInvProduk,
              idInvLotSerial: lotId,
              nomorDokumenMasuk: header.nomorDokumen,
              tanggalMasuk: sekarang,
              qtyMasuk: input.qtySelesai,
              qtyTerpakai: 0,
              biayaPersatuan: biayaMasuk.toFixed(4),
            });
            nilaiSatuan = biayaMasuk.toFixed(4);
          } else {
            // Konsumsi lapisan tertua dulu — lot dicocokkan bila gerakan berlot;
            // baris dikunci FOR UPDATE agar konsumsi paralel tidak dobel.
            const lapisanRows = await this.repo.listLapisanFifoKunci(tx, row.idInvProduk, lotId);
            const hasil = konsumsiLapisanFifo(
              lapisanRows.map((l) => ({
                id: l.id,
                sisa: l.qtyMasuk - l.qtyTerpakai,
                biaya: Number(l.biayaPersatuan),
              })),
              input.qtySelesai,
            );
            for (const p of hasil.pemakaian) {
              await this.repo.tambahQtyTerpakaiLapisan(tx, p.id, p.qty, sekarang);
            }
            // Lapisan kurang (data lama pra-patch) → fallback harga_biaya,
            // TIDAK menggagalkan konfirmasi — dicatat audit.
            if (hasil.fallbackQty > 0) {
              fallbackAudit.push({
                nomor: header.nomorDokumen,
                fallback_qty: hasil.fallbackQty,
                harga_biaya: hargaBiayaLama ?? 0,
              });
            }
            nilaiSatuan = nilaiPersatuanFifo(hasil, input.qtySelesai, hargaBiayaLama ?? 0)
              .toFixed(4);
          }
        }
      }

      const updated = (await this.repo.updateDetailById(tx, id, {
        qtySelesai: input.qtySelesai,
        idInvLotSerial: lotId,
        nilaiPersatuan: nilaiSatuan,
        tanggalSelesai: tuntas ? sekarang : null,
        version: row.version + 1,
        updatedAt: sekarang,
      }))!;

      // STATUS DOKUMEN di-derive dari progres seluruh baris dokumen (D-49):
      // semua SELESAI → SELESAI (+tanggal_selesai dokumen); ada progres →
      // SEBAGIAN; tanpa progres → status terbuka sebelumnya dipertahankan.
      await this.segarkanStatusHeader(tx, header);

      // SATU UoW: recompute saldo + audit + outbox events.
      if (tuntas) {
        await recomputeSaldoStok(tx);
        await this.emitEventsGerakanSelesai(tx, updated, header, ctx);
        await this.cekReorder(tx, row.idInvProduk, ctx);
      }

      // ---------------------------------------------------------------
      // Backorder otomatis (CFG-INV-05) — keluar/pindah parsial saat mode
      // BACKORDER_OTOMATIS → DOKUMEN sisa satu UoW (nomor baru prefix jenis
      // sama, jenis_sumber BACKORDER, status MENUNGGU_STOK, lot null).
      // ---------------------------------------------------------------
      if (!tuntas && JENIS_KELUAR_PINDAH.includes(header.jenis)) {
        const sisaQty = row.qtyDiminta - input.qtySelesai;
        const modeBackorder =
          (await this.config.getString("inventory", "CFG-INV-05", "TANYA_OPERATOR")) ??
          "TANYA_OPERATOR";
        if (sisaQty > 0 && modeBackorder === "BACKORDER_OTOMATIS") {
          const nomorSisa = await this.numbering.next(tx, "inventory", header.jenis, {
            prefix: PREFIX_JENIS[header.jenis],
            padding: 4,
          });
          const sisaHeader = await this.repo.insertHeader(tx, {
            entityId: newEntityId(),
            nomorDokumen: nomorSisa,
            jenis: header.jenis,
            status: "MENUNGGU_STOK",
            tanggalJadwal: sekarang,
            jenisSumber: "BACKORDER",
            entityIdSumber: header.nomorDokumen,
            idCoreUsers: ctx.actor?.id && ctx.actor.id > 0 ? ctx.actor.id : null,
            kodeJenisOperasi: header.kodeJenisOperasi,
            langkah: 1,
            totalLangkah: header.totalLangkah,
            idLokasiSumber: header.idLokasiSumber,
            idLokasiTujuan: header.idLokasiTujuan,
          });
          const sisaRow = await this.repo.insertDetail(tx, {
            entityId: newEntityId(),
            idInvGerakanHeader: sisaHeader.id,
            idInvProduk: row.idInvProduk,
            idInvLotSerial: null,
            idInvUnitUkur: row.idInvUnitUkur,
            qtyDiminta: sisaQty,
            qtySelesai: 0,
            entityIdSumber: header.nomorDokumen,
          });
          await this.audit.append(tx, [
            {
              moduleKey: "inventory",
              entityType: "inv_gerakan_stok",
              entityId: String(sisaRow.id),
              action: "backorder_buat",
              afterValue: {
                nomor: nomorSisa,
                sumber: header.nomorDokumen,
                qty_sisa: sisaQty,
                mode: modeBackorder,
              },
              actor: {
                idCoreUsers: ctx.actor?.id ?? null,
                actorName: ctx.actor?.username ?? "system",
                ipAddress: ctx.ipAddress,
                userAgent: ctx.userAgent,
              },
            },
          ]);
        }
      }

      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_gerakan_stok",
          entityId: String(id),
          action: "konfirmasi",
          beforeValue: { status: header.status, qty_selesai: row.qtySelesai },
          afterValue: {
            status: tuntas ? "SELESAI" : "SEBAGIAN",
            qty_selesai: input.qtySelesai,
            metode_valuasi: metode,
            nilai_persatuan: nilaiSatuan,
          },
          actor: {
            idCoreUsers: ctx.actor?.id ?? null,
            actorName: ctx.actor?.username ?? "system",
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
          },
        },
      ]);
      // Audit terpisah untuk fallback FIFO (lapisan kurang — data lama).
      for (const detail of fallbackAudit) {
        await this.audit.append(tx, [
          {
            moduleKey: "inventory",
            entityType: "inv_gerakan_stok",
            entityId: String(id),
            action: "valuasi_fifo_fallback",
            afterValue: detail,
            severity: "warning",
            actor: {
              idCoreUsers: ctx.actor?.id ?? null,
              actorName: ctx.actor?.username ?? "system",
              ipAddress: ctx.ipAddress,
              userAgent: ctx.userAgent,
            },
          },
        ]);
      }

      const map = await this.repo.muatView(tx, [id]);
      return map.get(id)!;
    });
  }

  /** Batal DOKUMEN — alasan wajib; hanya status terbuka; recompute saldo. */
  async batal(
    idRaw: string,
    input: { alasan: string },
    ctx: MutationContext,
  ): Promise<GerakanStokView> {
    const id = Number(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const { header } = await this.repo.muatRowLengkap(tx, id);
      if (!STATUS_TERBUKA.includes(header.status)) {
        throw DomainError.conflict(
          `Gerakan ${header.nomorDokumen} sudah final (${header.status}) — tidak bisa dibatalkan (INV-012).`,
          KODE_ERROR_INV.GERAKAN_FINAL,
        );
      }
      await this.repo.updateHeaderHidupReturning(tx, header.id, {
        status: "BATAL",
        alasan: input.alasan,
        version: header.version + 1,
        updatedAt: new Date(),
      });
      // Reservasi TERJADWAL/SEBAGIAN hilang → saldo (dipesan) ikut berubah.
      await recomputeSaldoStok(tx);
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_gerakan_stok",
          entityId: String(id),
          action: "batal",
          beforeValue: { status: header.status },
          afterValue: { status: "BATAL", alasan: input.alasan },
          severity: "warning",
          actor: {
            idCoreUsers: ctx.actor?.id ?? null,
            actorName: ctx.actor?.username ?? "system",
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
          },
        },
      ]);
      const map = await this.repo.muatView(tx, [id]);
      return map.get(id)!;
    });
  }

  /* -------------------------------------------------------------- */
  /* Reservasi (D-29)                                                */
  /* -------------------------------------------------------------- */

  /**
   * Reservasi stok untuk picking — syarat: dokumen terbuka jenis keluar/
   * pindah, status MENUNGGU_STOK/TERJADWAL. Saldo efektif cukup (on-hand −
   * dipesan lain ≥ qty diminta) → reservasi TERRESERVASI + status TERJADWAL;
   * kurang → 409 SALDO_TIDAK_CUKUP (INV-010). Satu dokumen = satu reservasi
   * penuh (parsial tetap TIDAK — D-29). PATCH 09: reservasi hidup di HEADER.
   */
  async reservasi(idRaw: string, ctx: MutationContext): Promise<GerakanStokView> {
    const id = Number(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const { detail: row, header } = await this.repo.muatRowLengkap(tx, id);
      if (!STATUS_TERBUKA.includes(header.status)) {
        throw DomainError.conflict(
          `Gerakan ${header.nomorDokumen} sudah final (${header.status}) — tidak bisa direservasi (INV-012).`,
          KODE_ERROR_INV.GERAKAN_FINAL,
        );
      }
      if (!JENIS_KELUAR_PINDAH.includes(header.jenis)) {
        throw DomainError.badRequest(
          `Jenis ${header.jenis} bukan gerakan keluar/pindah — reservasi hanya untuk keluar/pindah (INV-003).`,
          KODE_ERROR_INV.GERAKAN_TIDAK_SAH,
        );
      }
      if (header.status !== "MENUNGGU_STOK" && header.status !== "TERJADWAL") {
        throw DomainError.conflict(
          `Gerakan ${header.nomorDokumen} status ${header.status} — reservasi hanya untuk MENUNGGU_STOK/TERJADWAL (INV-003).`,
          KODE_ERROR_INV.GERAKAN_TIDAK_SAH,
        );
      }
      const lokasiSumber = row.idLokasiSumber ?? header.idLokasiSumber!;
      const butuh = row.qtyDiminta - row.qtySelesai;
      const efektif = await this.repo.saldoEfektifReservasi(
        tx,
        lokasiSumber,
        row.idInvProduk,
        row.idInvLotSerial,
        header.id,
      );
      if (efektif < butuh) {
        throw DomainError.conflict(
          `Saldo efektif ${efektif} < qty diminta ${butuh} — tidak bisa direservasi (INV-010).`,
          KODE_ERROR_INV.SALDO_TIDAK_CUKUP,
        );
      }
      await this.repo.updateHeaderHidup(tx, header.id, {
        reservasi: "TERRESERVASI",
        status: "TERJADWAL",
        version: header.version + 1,
        updatedAt: new Date(),
      });
      // Dipesan berubah (MENUNGGU_STOK → TERJADWAL + TERRESERVASI dihitung) — recompute.
      await recomputeSaldoStok(tx);
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_gerakan_stok",
          entityId: String(id),
          action: "reservasi",
          beforeValue: { status: header.status, reservasi: header.reservasi },
          afterValue: { status: "TERJADWAL", reservasi: "TERRESERVASI", qty: butuh },
          actor: {
            idCoreUsers: ctx.actor?.id ?? null,
            actorName: ctx.actor?.username ?? "system",
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
          },
        },
      ]);
      const map = await this.repo.muatView(tx, [id]);
      return map.get(id)!;
    });
  }

  /**
   * Batal reservasi — reservasi kembali TIDAK, status TETAP (tidak diubah);
   * saldo efektif terbebas → recompute + audit.
   */
  async batalReservasi(idRaw: string, ctx: MutationContext): Promise<GerakanStokView> {
    const id = Number(idRaw);
    return this.uow.withTransaction(async (tx) => {
      const { header } = await this.repo.muatRowLengkap(tx, id);
      if (header.reservasi !== "TERRESERVASI") {
        throw DomainError.conflict(
          `Gerakan ${header.nomorDokumen} tidak sedang TERRESERVASI — tidak ada reservasi untuk dibatalkan (INV-003).`,
          KODE_ERROR_INV.GERAKAN_TIDAK_SAH,
        );
      }
      await this.repo.updateHeaderHidup(tx, header.id, {
        reservasi: "TIDAK",
        version: header.version + 1,
        updatedAt: new Date(),
      });
      await recomputeSaldoStok(tx);
      await this.audit.append(tx, [
        {
          moduleKey: "inventory",
          entityType: "inv_gerakan_stok",
          entityId: String(id),
          action: "batal_reservasi",
          beforeValue: { status: header.status, reservasi: "TERRESERVASI" },
          afterValue: { status: header.status, reservasi: "TIDAK" },
          actor: {
            idCoreUsers: ctx.actor?.id ?? null,
            actorName: ctx.actor?.username ?? "system",
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
          },
        },
      ]);
      const map = await this.repo.muatView(tx, [id]);
      return map.get(id)!;
    });
  }

  /** View lengkap utk sekumpulan id — publik (dipakai picking detail). */
  async viewsByIds(ids: number[]): Promise<GerakanStokView[]> {
    const map = await this.repo.muatView(this.db, ids);
    return ids.map((id) => map.get(id)).filter((v): v is GerakanStokView => v != null);
  }

  /* -------------------------------------------------------------- */
  /* Internal                                                        */
  /* -------------------------------------------------------------- */

  /**
   * STATUS DOKUMEN di-derive dari progres baris (D-49): semua SELESAI →
   * SELESAI (+tanggal_selesai dokumen); ada progres → SEBAGIAN; tanpa
   * progres → status terbuka sebelumnya dipertahankan. BATAL tidak disentuh.
   */
  private async segarkanStatusHeader(tx: Tx, header: HeaderRow): Promise<void> {
    if (header.status === "BATAL") return;
    const agg = await this.repo.muatAggProgresHeader(tx, header.id);
    const total = agg?.total ?? 0;
    const selesai = agg?.selesai ?? 0;
    const sekarang = new Date();
    if (total > 0 && selesai === total) {
      await this.repo.updateHeaderById(tx, header.id, {
        status: "SELESAI",
        tanggalSelesai: sekarang,
        updatedAt: sekarang,
      });
    } else if (selesai > 0 || (agg?.adaProgres ?? 0) > 0) {
      if (header.status !== "SEBAGIAN") {
        await this.repo.updateHeaderById(tx, header.id, { status: "SEBAGIAN", updatedAt: sekarang });
      }
    }
  }

  /**
   * Validasi pasangan lokasi per arah (INV-BR03) — 400 GERAKAN_TIDAK_SAH.
   */
  private assertPasanganSah(jenis: JenisGerakan, jenisSumber: string, jenisTujuan: string) {
    const arah = ARAH_GERAKAN[jenis];
    const sah = PASANGAN_LOKASI_SAH[arah];
    const cocok = sah.some(
      ([s, t]) => s === jenisSumber && t === jenisTujuan,
    );
    if (!cocok) {
      throw DomainError.badRequest(
        `Pasangan lokasi ${jenisSumber} → ${jenisTujuan} tidak sah untuk jenis ${jenis} (INV-003).`,
        KODE_ERROR_INV.GERAKAN_TIDAK_SAH,
      );
    }
  }

  /**
   * FEFO paksa (D-31) — pilih otomatis lot saldo tertua utk gerakan keluar
   * kategori LOT/SERIAL tanpa lot: kandidat repo (join READMODEL saldo per
   * lot di lokasi sumber WHERE qty_on_hand > 0 ORDER tanggal_kedaluwarsa
   * NULLS LAST). Mode CFG-INV-02 BLOKIR: lot KEDALUWARSA dilewati bila ada
   * kandidat lain; bila semua kedaluwarsa, lot tertua tetap dikembalikan
   * agar error yang muncul INV-008 (diblokir) — bukan INV-007 (lot wajib).
   */
  private async pilihLotFefo(tx: Tx, idLokasiSumber: number, idProduk: number): Promise<number | null> {
    const modeKedaluwarsa =
      (await this.config.getString("inventory", "CFG-INV-02", "NONAKTIF")) ?? "NONAKTIF";
    const kandidat = await this.repo.cariKandidatLotFefo(tx, idLokasiSumber, idProduk);
    if (kandidat.length === 0) return null;
    if (modeKedaluwarsa === "BLOKIR") {
      const sah = kandidat.find((k) => k.status !== "KEDALUWARSA");
      return (sah ?? kandidat[0]).id;
    }
    return kandidat[0].id;
  }

  /**
   * Event outbox gerakan SELESAI — M16 (selalu), M02 (PENGIRIMAN), M04
   * (PENERIMAAN). Idempoten per move_id (kunci payload `_key`).
   */
  private async emitEventsGerakanSelesai(
    tx: Tx,
    row: DetailRow,
    header: HeaderRow,
    ctx: MutationContext,
  ) {
    const lokasiSumber = row.idLokasiSumber ?? header.idLokasiSumber!;
    const lokasiTujuan = row.idLokasiTujuan ?? header.idLokasiTujuan!;
    const tujuan = await this.repo.muatGudangIdLokasi(tx, lokasiTujuan);
    const sumber = await this.repo.muatGudangIdLokasi(tx, lokasiSumber);
    const nilai = Number(row.nilaiPersatuan ?? 0) * row.qtySelesai;
    const gudangId = tujuan?.gudangId ?? sumber?.gudangId ?? null;
    const payloadBase = {
      moveId: row.id,
      nomorDokumen: header.nomorDokumen,
      jenis: header.jenis,
      qtySelesai: row.qtySelesai,
      nilai,
      gudang: gudangId,
    };
    await this.outbox.enqueue(tx, {
      topic: "inventory.move.completed", // M16 → ACC (valuasi)
      key: `move:${row.id}`,
      payload: payloadBase,
    });
    if (header.jenis === "PENGIRIMAN") {
      await this.outbox.enqueue(tx, {
        topic: "inventory.delivery.completed", // M02 → SLS
        key: `delivery:${row.id}`,
        payload: { ...payloadBase, entityIdSumber: row.entityIdSumber },
      });
    }
    if (header.jenis === "PENERIMAAN") {
      await this.outbox.enqueue(tx, {
        topic: "inventory.receipt.completed", // M04 → PUR
        key: `receipt:${row.id}`,
        payload: { ...payloadBase, entityIdSumber: row.entityIdSumber },
      });
    }
  }

  /**
   * Reorder check (M27, INV-BR13) — bila CFG-INV-10 OTOMATIS dan saldo
   * efektif < stok_minimum dan reorder_aktif → enqueue
   * `inventory.reorder.triggered` idempoten per produk-periode (satu event
   * per produk per hari — cek core_outbox_events hari ini).
   */
  private async cekReorder(tx: Tx, idProduk: number, ctx: MutationContext) {
    const mode = (await this.config.getString("inventory", "CFG-INV-10", "MANUAL_HARIAN")) ?? "MANUAL_HARIAN";
    if (mode !== "OTOMATIS") return;
    const produk = await this.repo.muatProdukReorder(tx, idProduk);
    if (!produk || !produk.reorderAktif || produk.stokMinimum <= 0) return;

    const saldo = await this.repo.muatSaldoAggProduk(tx, idProduk);
    const efektif = (saldo?.onHand ?? 0) - (saldo?.dipesan ?? 0);
    if (efektif >= produk.stokMinimum) return;

    // Idempoten per produk-periode: satu event per produk per hari.
    const jumlahSudah = await this.repo.hitungOutboxReorderHariIni(tx, idProduk);
    if (jumlahSudah > 0) return;

    await this.outbox.enqueue(tx, {
      topic: "inventory.reorder.triggered", // M27 → PUR
      key: `reorder:${idProduk}:${new Date().toISOString().slice(0, 10)}`,
      payload: {
        produkId: idProduk,
        sku: produk.kodeProduk,
        saldoEfektif: efektif,
        stokMinimum: produk.stokMinimum,
        stokMaksimum: produk.stokMaksimum,
        qtySaran: Math.max(0, (produk.stokMaksimum ?? produk.stokMinimum) - efektif),
      },
    });
  }
}
