"use client";

/**
 * Panel harga model — daftar baris harga HISTORIS model terpilih
 * (`useHargaList`, aktif saat panel terbuka) + tombol tambah membuka dialog
 * `HargaForm`. Kontrak harga: harga baru = baris baru `mulaiBerlaku`, TIDAK
 * pernah mengubah histori harga lama (audit biaya tetap benar).
 */
import { useState } from "react";
import { Plus } from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { GuardedButton } from "@/lib/ui-guard";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TableFeedback } from "@/components/shared/table-states";
import { useHargaList } from "@/modules/ai/hooks/model-hooks";
import { formatUangAi } from "@/modules/ai/types/pemakaian-types";
import { formatDate } from "@/lib/format";
import { HargaForm } from "@/modules/ai/components/model/harga-form";
import type { ModelAiView } from "@nexierp/schemas";

export function ModelHargaPanel(props: {
  model: ModelAiView | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onVersiBentrok: () => void;
}) {
  const model = props.model;
  const list = useHargaList(model?.id ?? null, props.open);
  const rows = list.data ?? [];
  const [tambahOpen, setTambahOpen] = useState(false);

  return (
    <>
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            Harga {model?.nama ?? ""}{" "}
            <span className="font-mono text-sm text-muted-foreground">({model?.kode})</span>
          </DialogTitle>
          <DialogDescription>
            Harga per 1 juta satuan (mata uang {model?.mataUang ?? "—"}). Tambah
            harga = baris <span className="font-medium">mulai berlaku</span> baru —
            histori harga lama tidak pernah diubah.
          </DialogDescription>
        </DialogHeader>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Mulai Berlaku</TableHead>
              <TableHead className="text-right">Input</TableHead>
              <TableHead className="text-right">Cache</TableHead>
              <TableHead className="text-right">Cache Tulis</TableHead>
              <TableHead className="text-right">Output</TableHead>
              <TableHead className="hidden md:table-cell">Sumber</TableHead>
            </TableRow>
          </TableHeader>
          <TableFeedback
            isLoading={list.isLoading}
            error={list.error}
            isEmpty={rows.length === 0}
            colSpan={COLS}
            onRetry={() => void list.refetch()}
            emptyTitle="Belum ada baris harga"
            emptyDescription="Panggilan ditolak AI-009 sampai ada baris harga berlaku untuk tanggal berjalan."
          />
          {list.isLoading || list.error || rows.length === 0 ? null : (
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="whitespace-nowrap text-sm font-medium">
                    {formatDate(row.mulaiBerlaku)}
                  </TableCell>
                  <TableCell className="text-right text-sm">
                    {formatUangAi(row.hargaInput1m, model?.mataUang ?? "USD")}
                  </TableCell>
                  <TableCell className="text-right text-sm text-muted-foreground">
                    {formatUangAi(row.hargaCache1m, model?.mataUang ?? "USD")}
                  </TableCell>
                  <TableCell className="text-right text-sm text-muted-foreground">
                    {formatUangAi(row.hargaCacheTulis1m, model?.mataUang ?? "USD")}
                  </TableCell>
                  <TableCell className="text-right text-sm">
                    {formatUangAi(row.hargaOutput1m, model?.mataUang ?? "USD")}
                  </TableCell>
                  <TableCell
                    className="hidden max-w-[180px] truncate text-xs text-muted-foreground md:table-cell"
                    title={row.sumberHarga ?? undefined}
                  >
                    {row.sumberHarga ?? "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          )}
        </Table>

        <div className="flex justify-end">
          <GuardedButton
            permission={{ method: "POST", path: "/ai/model" }}
            onClick={() => setTambahOpen(true)}
            disabled={!model}
          >
            <Plus className="size-4" /> Tambah Harga
          </GuardedButton>
        </div>
      </DialogContent>
    </Dialog>

    {model && (
      <HargaForm
        key={model.id}
        model={model}
        open={tambahOpen}
        onOpenChange={setTambahOpen}
        onVersiBentrok={props.onVersiBentrok}
      />
    )}
    </>
  );
}

/* Jumlah kolom tabel (keadaan feedback). */
const COLS = 6;
