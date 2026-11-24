"use client";

/* ------------------------------------------------------------------ */
/* Patch 59 — Dialog "Generate dari GR PO": tabel GR PUR eligible       */
/* (DITERIMA, belum dimutasi, ada baris non-TOLAK) + radio-select satu  */
/* baris + lokasi tujuan opsional. 1 GR = 1 mutasi — dobel generate     */
/* ditolak server (409 INV-022 GR_TIDAK_ELIGIBEL).                      */
/* ------------------------------------------------------------------ */

import { useState } from "react";
import { WandSparkles } from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StateBlock } from "@/components/shared/table-states";
import { formatDate, formatNumber } from "@/lib/format";
import { type GrEligibleView, type MutasiDokumenView } from "@nexierp/schemas";
import { useGenerateGrAksi } from "@/modules/inv/hooks/gerakan-mutasi-dokumen-aksi-hooks";
import { LokasiPicker } from "@/modules/inv/components/picker/lokasi-picker";

export function DialogGenerateGr(props: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onSelesai: () => void;
  /** Draft hasil generate — dibuka otomatis di dialog ubah (fetch detail by id). */
  onGenerated: (dok: MutasiDokumenView) => void;
}) {
  const aksi = useGenerateGrAksi({ enabled: props.open });
  const gr = aksi.gr;
  // Pilihan direset via remount per open (key di pemanggil) — daftar eligible
  // selalu segar (staleTime 0) dan radio mulai kosong.
  const [pilih, setPilih] = useState<number | null>(null);
  const [idLokasiTujuan, setIdLokasiTujuan] = useState<number | null>(null);

  const rows = gr.data ?? [];

  const submit = async () => {
    if (pilih == null) return;
    const dok = await aksi.submit(pilih, idLokasiTujuan);
    if (dok) {
      props.onOpenChange(false);
      props.onSelesai();
      props.onGenerated(dok);
    }
  };

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Generate Mutasi dari GR PO</DialogTitle>
          <DialogDescription>
            Pilih Goods Receipt PUR berstatus DITERIMA yang belum dimutasi — sistem membuat dokumen
            mutasi DRAFT PENERIMAAN (item dikonversi ke satuan dasar + harga PO). Lanjutkan dengan
            Ajukan → keputusan → posting seperti mutasi biasa. Satu GR hanya bisa dimutasi sekali.
          </DialogDescription>
        </DialogHeader>

        <StateBlock
          isLoading={gr.isLoading}
          error={gr.error}
          isEmpty={rows.length === 0}
          onRetry={() => void gr.refetch()}
          emptyTitle="Tidak ada GR eligible"
          emptyDescription="Semua GR DITERIMA sudah dimutasi, atau belum ada GR dengan baris non-TOLAK."
        >
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <span className="sr-only">Pilih</span>
                  </TableHead>
                  <TableHead>Nomor GR</TableHead>
                  <TableHead>PO</TableHead>
                  <TableHead>Pemasok</TableHead>
                  <TableHead className="hidden md:table-cell">Gudang</TableHead>
                  <TableHead className="hidden md:table-cell">Tanggal Terima</TableHead>
                  <TableHead className="text-right">Total Qty</TableHead>
                  <TableHead className="text-right">Baris</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r: GrEligibleView) => (
                  <TableRow
                    key={r.idPurPenerimaan}
                    data-state={pilih === r.idPurPenerimaan ? "selected" : undefined}
                    className="cursor-pointer"
                    onClick={() => setPilih(r.idPurPenerimaan)}
                  >
                    <TableCell>
                      <input
                        type="radio"
                        name="gr-eligible"
                        checked={pilih === r.idPurPenerimaan}
                        onChange={() => setPilih(r.idPurPenerimaan)}
                        onClick={(e) => e.stopPropagation()}
                        className="accent-primary"
                        aria-label={`Pilih GR ${r.nomorGr}`}
                      />
                    </TableCell>
                    <TableCell className="font-mono text-sm font-medium">{r.nomorGr}</TableCell>
                    <TableCell className="font-mono text-sm">{r.nomorPo}</TableCell>
                    <TableCell className="max-w-[160px] truncate text-sm">{r.namaPemasok}</TableCell>
                    <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                      {r.kodeGudang ?? "—"}
                    </TableCell>
                    <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                      {r.tanggalTerima ? formatDate(r.tanggalTerima) : "—"}
                    </TableCell>
                    <TableCell className="text-right text-sm tabular-nums">{formatNumber(r.totalQty)}</TableCell>
                    <TableCell className="text-right text-sm tabular-nums">{r.jumlahBaris}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </StateBlock>

        <div className="grid gap-1.5">
          <Label>Lokasi tujuan (opsional)</Label>
          <LokasiPicker
            jenis="INTERNAL"
            value={idLokasiTujuan}
            onValueChange={(id) => setIdLokasiTujuan(id)}
            placeholder="Default: INTERNAL di gudang GR"
          />
          <p className="text-[11px] text-muted-foreground">
            Kosongkan untuk memakai lokasi INTERNAL default di gudang tempat GR diterima.
          </p>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => props.onOpenChange(false)}>
            Batal
          </Button>
          <Button onClick={submit} disabled={pilih == null || aksi.isPending}>
            <WandSparkles className="size-4" />
            {aksi.isPending ? "Menyimpan…" : "Generate Mutasi"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
