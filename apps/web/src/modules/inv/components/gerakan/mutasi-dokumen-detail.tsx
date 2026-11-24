"use client";

/* ------------------------------------------------------------------ */
/* Patch 59 — Dialog detail dokumen mutasi: items lengkap + kolom       */
/* "Harga PO" (readonly, "—" bila baris manual) + chip sumber GR.       */
/* ------------------------------------------------------------------ */

import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StateBlock } from "@/components/shared/table-states";
import { formatDate, formatIDR, formatNumber } from "@/lib/format";
import { LABEL_JENIS_GERAKAN, type MutasiDokumenView } from "@nexierp/schemas";
import { useMutasiDokumenDetail } from "@/modules/inv/hooks/gerakan-hooks";
import { StatusMutasiBadge } from "@/components/shared/status-badge";

export function DetailMutasiDialog(props: {
  dok: MutasiDokumenView | null;
  onOpenChange: (v: boolean) => void;
}) {
  // Detail live (items lengkap) — list ringkas tidak menjamin items terisi.
  const detail = useMutasiDokumenDetail(props.dok?.id ?? null, Boolean(props.dok));
  const d = detail.data ?? props.dok;

  return (
    <Dialog open={Boolean(props.dok)} onOpenChange={props.onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {d?.kode} {d && <StatusMutasiBadge status={d.status} />}
          </DialogTitle>
          <DialogDescription>
            {d
              ? `${LABEL_JENIS_GERAKAN[d.jenis]} · ${d.namaLokasiSumber} → ${d.namaLokasiTujuan} · ${formatDate(d.tanggalDokumen)}`
              : "Memuat…"}
            {d?.idPurPenerimaan != null && (
              <span className="mt-1.5 flex w-fit">
                <Badge variant="outline" className="font-mono text-[10px]">
                  GR {d.nomorGr ?? "—"} · {d.nomorPo ?? "—"}
                </Badge>
              </span>
            )}
          </DialogDescription>
        </DialogHeader>
        {d && (
          <div className="grid gap-3 text-sm">
            <div className="grid grid-cols-2 gap-2">
              <p>
                <span className="text-muted-foreground">Penyusun:</span> {d.namaPenyusun ?? "—"}
              </p>
              <p>
                <span className="text-muted-foreground">Penyetuju:</span> {d.namaPenyetuju ?? "—"}
              </p>
              <p className="col-span-2">
                <span className="text-muted-foreground">Alasan:</span> {d.alasan ?? "—"}
              </p>
              {d.idPurPenerimaan != null && (
                <p className="col-span-2 text-muted-foreground">
                  Digenerate dari Goods Receipt PUR — harga satuan mengikuti PO.
                </p>
              )}
            </div>
            <StateBlock
              isLoading={detail.isLoading}
              error={detail.error}
              isEmpty={(d.items ?? []).length === 0}
              onRetry={() => void detail.refetch()}
              emptyTitle="Tidak ada baris"
            >
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Produk</TableHead>
                    <TableHead>Lot</TableHead>
                    <TableHead>Unit</TableHead>
                    <TableHead className="text-right">Qty</TableHead>
                    <TableHead className="text-right">Harga PO</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.items.map((it) => (
                    <TableRow key={it.id}>
                      <TableCell className="text-sm">
                        <span className="block max-w-[220px] truncate">{it.namaProduk}</span>
                        <span className="block font-mono text-[11px] text-muted-foreground">{it.kodeProduk}</span>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">{it.kodeLot ?? "—"}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{it.kodeUnit}</TableCell>
                      <TableCell className="text-right text-sm tabular-nums">{formatNumber(it.qtyDiminta)}</TableCell>
                      <TableCell className="text-right text-sm tabular-nums">
                        {it.hargaSatuanPo != null ? formatIDR(it.hargaSatuanPo) : "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </StateBlock>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
