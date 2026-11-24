"use client";

/**
 * Grid ledger pemakaian AI — tabel presentasional murni (satu fungsi
 * tampilan, append-only: tanpa aksi baris). Kolom uang memakai
 * `formatUangAi` per baris dengan mataUang baris; badge hasil via
 * PETA_WARNA_HASIL_AI. Kolom uang saja — tanpa satuan hitung internal.
 */
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TableFeedback } from "@/components/shared/table-states";
import { SortableHead } from "@/components/shared/list-controls";
import { BadgeStatusAi } from "@/modules/ai/components/ai-ui/badge-status-ai";
import { PETA_WARNA_HASIL_AI } from "@/modules/ai/types/pemakaian-types";
import { formatDurasiAi, formatUangAi } from "@/modules/ai/types/pemakaian-types";
import { LABEL_SUMBER_PEMAKAIAN_AI } from "@nexierp/schemas";
import type { PemakaianAiView } from "@nexierp/schemas";
import { formatDateTime } from "@/lib/format";

export function PemakaianGrid(props: {
  rows: PemakaianAiView[];
  isLoading: boolean;
  error: unknown;
  onRetry: () => void;
  sort: string;
  onToggleSort: (field: string) => void;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <SortableHead field="waktu" sort={props.sort} onToggle={props.onToggleSort}>
            Waktu
          </SortableHead>
          <TableHead className="hidden md:table-cell">Provider</TableHead>
          <TableHead>Model</TableHead>
          <TableHead className="hidden lg:table-cell">Sumber</TableHead>
          <SortableHead
            field="biaya"
            sort={props.sort}
            onToggle={props.onToggleSort}
            className="text-right"
          >
            Biaya
          </SortableHead>
          <TableHead className="hidden sm:table-cell text-right">Durasi</TableHead>
          <SortableHead field="hasil" sort={props.sort} onToggle={props.onToggleSort}>
            Hasil
          </SortableHead>
        </TableRow>
      </TableHeader>
      <TableFeedback
        isLoading={props.isLoading}
        error={props.error}
        isEmpty={props.rows.length === 0}
        colSpan={COLS}
        onRetry={props.onRetry}
        emptyTitle="Belum ada pemakaian tercatat"
        emptyDescription="Ledger terisi otomatis dari chatbot WA, uji koneksi & uji panggilan."
      />
      {props.isLoading || props.error || props.rows.length === 0 ? null : (
        <TableBody>
          {props.rows.map((row) => (
            <TableRow key={row.id}>
              <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                {formatDateTime(row.waktu)}
              </TableCell>
              <TableCell className="hidden text-sm md:table-cell">{row.providerNama}</TableCell>
              <TableCell>
                <span className="block text-sm font-medium">{row.modelNama}</span>
                <span className="block font-mono text-[11px] text-muted-foreground">
                  {row.modelKode}
                </span>
              </TableCell>
              <TableCell className="hidden text-sm lg:table-cell">
                {LABEL_SUMBER_PEMAKAIAN_AI[row.sumber as keyof typeof LABEL_SUMBER_PEMAKAIAN_AI] ?? row.sumber}
              </TableCell>
              <TableCell className="text-right text-sm font-bold">
                {formatUangAi(row.biaya, row.mataUang)}
              </TableCell>
              <TableCell className="hidden text-right text-sm text-muted-foreground sm:table-cell">
                {formatDurasiAi(row.durasiMs)}
              </TableCell>
              <TableCell>
                <BadgeStatusAi
                  status={row.hasil}
                  petaWarna={PETA_WARNA_HASIL_AI}
                  label={row.hasil === "BERHASIL" ? "Berhasil" : "Gagal"}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      )}
    </Table>
  );
}

/* Jumlah kolom tabel (keadaan feedback). */
const COLS = 7;
