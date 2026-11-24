"use client";

/**
 * Grid model LLM — tabel presentasional murni (satu fungsi tampilan).
 * Budget tampil dalam uang (`formatBudgetAi`); kolom Aktif = Switch toggle
 * (guard PATCH /ai/model, disabled saat pending); aksi baris: Harga (panel
 * historis), Ubah, Hapus (blokir AI-014 dari server). Baris NONAKTIF
 * ditandai badge + hint "tidak bisa dipakai modul lain".
 */
import { Coins, Pencil, Trash2 } from "@/components/icons";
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
import { RowActionsDropdown } from "@/components/shared/row-actions";
import { Switch } from "@/components/ui/switch";
import { PermissionGate } from "@/lib/ui-guard";
import { BadgeStatusAi } from "@/modules/ai/components/ai-ui/badge-status-ai";
import { PETA_WARNA_AKTIF_AI } from "@/modules/ai/types/ai-ui-types";
import { formatBudgetAi, formatKonteksAi } from "@/modules/ai/types/model-types";
import { LABEL_STATUS_AKTIF_AI } from "@nexierp/schemas";
import type { ModelAiView } from "@nexierp/schemas";

export function ModelGrid(props: {
  rows: ModelAiView[];
  isLoading: boolean;
  error: unknown;
  onRetry: () => void;
  sort: string;
  onToggleSort: (field: string) => void;
  onHarga: (row: ModelAiView) => void;
  onUbah: (row: ModelAiView) => void;
  onHapus: (row: ModelAiView) => void;
  onUbahStatus: (row: ModelAiView) => void;
  statusPendingId: number | null;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-10">Aksi</TableHead>
          <TableHead>Model</TableHead>
          <TableHead className="hidden md:table-cell">Provider</TableHead>
          <TableHead className="hidden lg:table-cell text-right">Budget / bulan</TableHead>
          <TableHead className="hidden xl:table-cell text-right">Konteks / Max out</TableHead>
          <SortableHead field="status" sort={props.sort} onToggle={props.onToggleSort}>
            Status
          </SortableHead>
          <TableHead className="text-center">Aktif</TableHead>
        </TableRow>
      </TableHeader>
      <TableFeedback
        isLoading={props.isLoading}
        error={props.error}
        isEmpty={props.rows.length === 0}
        colSpan={COLS}
        onRetry={props.onRetry}
        emptyTitle="Belum ada model LLM"
        emptyDescription="Tambahkan model per provider (mis. gpt-4o-mini) lengkap dengan budget bulanan & baris harga."
      />
      {props.isLoading || props.error || props.rows.length === 0 ? null : (
        <TableBody>
          {props.rows.map((row) => (
            <TableRow key={row.id}>
              <TableCell>
                <RowActionsDropdown
                  row={row}
                  label={row.kode}
                  actions={[
                    {
                      label: "Harga",
                      icon: Coins,
                      permission: { method: "POST", path: "/ai/model" },
                      onSelect: props.onHarga,
                    },
                    {
                      label: "Ubah",
                      icon: Pencil,
                      onSelect: props.onUbah,
                    },
                    {
                      label: "Hapus",
                      icon: Trash2,
                      destructive: true,
                      separatorBefore: true,
                      onSelect: props.onHapus,
                    },
                  ]}
                />
              </TableCell>
              <TableCell>
                <span className="block text-sm font-medium">{row.nama}</span>
                <span className="block font-mono text-[11px] text-muted-foreground">{row.kode}</span>
              </TableCell>
              <TableCell className="hidden text-sm md:table-cell">
                <span className="block">{row.providerNama}</span>
                <span className="block font-mono text-[11px] text-muted-foreground">
                  {row.providerKode}
                </span>
              </TableCell>
              <TableCell className="hidden text-right text-sm lg:table-cell">
                <span className="font-medium">{formatBudgetAi(row.budgetBulanan, row.mataUang)}</span>
              </TableCell>
              <TableCell className="hidden text-right text-sm text-muted-foreground xl:table-cell">
                {formatKonteksAi(row.konteksWindow)} / {formatKonteksAi(row.maxOutput)}
              </TableCell>
              <TableCell>
                <BadgeStatusAi
                  status={row.status}
                  petaWarna={PETA_WARNA_AKTIF_AI}
                  label={LABEL_STATUS_AKTIF_AI[row.status]}
                />
                {row.status === "NONAKTIF" && (
                  <span className="mt-0.5 block text-[11px] text-muted-foreground">
                    tidak bisa dipakai modul lain
                  </span>
                )}
              </TableCell>
              <TableCell className="text-center">
                <PermissionGate permission={{ method: "PATCH", path: "/ai/model" }} mode="disable">
                  <Switch
                    checked={row.status === "AKTIF"}
                    disabled={props.statusPendingId === row.id}
                    aria-label={`Aktifkan model ${row.kode}`}
                    onCheckedChange={() => props.onUbahStatus(row)}
                  />
                </PermissionGate>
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
