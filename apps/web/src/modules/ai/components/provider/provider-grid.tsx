"use client";

/**
 * Grid provider LLM — tabel presentasional murni (satu fungsi tampilan).
 * Kunci API TIDAK pernah ditampilkan — kolom "Kunci" hanya penanda
 * sudah/belum tersimpan (view `apiKeyDisimpan`). Aksi baris: Uji Koneksi,
 * Ubah, Hapus (blokir AI-013 dari server).
 */
import { Pencil, PlugZap, Trash2 } from "@/components/icons";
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
import { BadgeStatusAi } from "@/modules/ai/components/ai-ui/badge-status-ai";
import { PETA_WARNA_STATUS_KONFIG_AI } from "@/modules/ai/types/provider-types";
import { LABEL_STATUS_KONFIGURASI_AI, LABEL_ENVIRONMENT_AI } from "@nexierp/schemas";
import type { ProviderAiView } from "@nexierp/schemas";

export function ProviderGrid(props: {
  rows: ProviderAiView[];
  isLoading: boolean;
  error: unknown;
  onRetry: () => void;
  sort: string;
  onToggleSort: (field: string) => void;
  onUji: (row: ProviderAiView) => void;
  onUbah: (row: ProviderAiView) => void;
  onHapus: (row: ProviderAiView) => void;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-10">Aksi</TableHead>
          <TableHead>Provider</TableHead>
          <TableHead className="hidden md:table-cell">Environment</TableHead>
          <TableHead className="hidden xl:table-cell">Base URL</TableHead>
          <TableHead className="hidden sm:table-cell">Kunci</TableHead>
          <SortableHead field="status" sort={props.sort} onToggle={props.onToggleSort}>
            Status
          </SortableHead>
        </TableRow>
      </TableHeader>
      <TableFeedback
        isLoading={props.isLoading}
        error={props.error}
        isEmpty={props.rows.length === 0}
        colSpan={COLS}
        onRetry={props.onRetry}
        emptyTitle="Belum ada provider LLM"
        emptyDescription="Tambahkan vendor (mis. OpenAI) lengkap dengan API key, lalu uji koneksi sebelum dipakai model."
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
                      label: "Uji Koneksi",
                      icon: PlugZap,
                      permission: { method: "POST", path: "/ai/provider" },
                      onSelect: props.onUji,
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
                {LABEL_ENVIRONMENT_AI[row.environment]}
              </TableCell>
              <TableCell className="hidden max-w-[220px] truncate font-mono text-[11px] text-muted-foreground xl:table-cell" title={row.baseUrl ?? undefined}>
                {row.baseUrl ?? "—"}
              </TableCell>
              <TableCell className="hidden text-sm sm:table-cell">
                {row.apiKeyDisimpan ? "✓ tersimpan" : <span className="text-muted-foreground">—</span>}
              </TableCell>
              <TableCell>
                <BadgeStatusAi
                  status={row.status}
                  petaWarna={PETA_WARNA_STATUS_KONFIG_AI}
                  label={LABEL_STATUS_KONFIGURASI_AI[row.status]}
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
const COLS = 6;
