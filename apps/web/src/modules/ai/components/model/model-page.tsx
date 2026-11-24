"use client";

/**
 * Halaman MODEL & HARGA AI — orkestrator satu pintu: query list + filter
 * provider/status, state dialog ubah/hapus & panel harga via hook aksi;
 * grid, form & panel menerima data via props. Toggle Aktif/NONAKTIF baris
 * grid lewat `useUbahStatusModelAksi` (banner versi bentrok sama). Budget =
 * uang per bulan (bukan token — keputusan pemilik 2026-11-23).
 */
import { useState } from "react";
import { Plus } from "@/components/icons";
import { PageHeader } from "@/components/shared/page-header";
import { GuardedButton } from "@/lib/ui-guard";
import { Card, CardContent } from "@/components/ui/card";
import { ServerPager } from "@/components/shared/page-size-select";
import { DEFAULT_PAGE_SIZE } from "@/lib/pagination";
import { STATUS_AKTIF_AI, LABEL_STATUS_AKTIF_AI } from "@nexierp/schemas";
import type { ModelAiView } from "@nexierp/schemas";
import { ListControlsRow, type FilterSelect } from "@/components/shared/list-toolbar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useListControls } from "@/components/shared/list-controls";
import { VersiBentrokBanner } from "@/components/shared/table-states";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useModelList } from "@/modules/ai/hooks/model-hooks";
import { useOpsiProvider } from "@/modules/ai/hooks/provider-hooks";
import { useHapusModelAksi, useUbahStatusModelAksi } from "@/modules/ai/hooks/model-aksi-hooks";
import { ModelGrid } from "@/modules/ai/components/model/model-grid";
import { ModelForm } from "@/modules/ai/components/model/model-form";
import { ModelHargaPanel } from "@/modules/ai/components/model/model-harga-panel";

export function ModelPage() {
  const ctl = useListControls();
  const [dialog, setDialog] = useState<{ open: boolean; row?: ModelAiView }>({ open: false });
  const [hapus, setHapus] = useState<ModelAiView | null>(null);
  const [harga, setHarga] = useState<{ open: boolean; model: ModelAiView | null }>({ open: false, model: null });
  const [bentrok, setBentrok] = useState(false);
  const [providerFilter, setProviderFilter] = useState("all");

  const params = {
    idAiProvider: providerFilter !== "all" ? Number(providerFilter) : undefined,
    status: ctl.status !== "all" ? (ctl.status as (typeof STATUS_AKTIF_AI)[number]) : undefined,
    page: ctl.requestedPage,
    limit: DEFAULT_PAGE_SIZE,
    sort: ctl.sort,
    search: ctl.debouncedSearch || undefined,
  };
  const list = useModelList(params);
  const opsiProvider = useOpsiProvider();
  const totalPages = list.data?.totalPages ?? 1;
  const page = Math.min(ctl.requestedPage, totalPages);
  const rows = list.data?.rows ?? [];

  const hapusAksi = useHapusModelAksi({ onVersiBentrok: () => setBentrok(true) });
  const ubahStatusAksi = useUbahStatusModelAksi({ onVersiBentrok: () => setBentrok(true) });

  const filters: FilterSelect[] = [
    {
      value: ctl.status,
      onValueChange: ctl.setStatus,
      options: [
        { v: "all", label: "Semua status" },
        ...STATUS_AKTIF_AI.map((s) => ({ v: s, label: LABEL_STATUS_AKTIF_AI[s] })),
      ],
    },
  ];

  return (
    <div>
      <PageHeader
        title="Model & Harga LLM"
        description="Model LLM per provider — budget bulanan dalam uang (bukan token) dan harga historis per tanggal berlaku; perubahan harga selalu baris baru."
        actions={
          <GuardedButton
            permission={{ method: "POST", path: "/ai/model" }}
            onClick={() => setDialog({ open: true })}
          >
            <Plus className="size-4" /> Tambah Model
          </GuardedButton>
        }
      />

      <VersiBentrokBanner show={bentrok} onRefresh={() => void list.refetch()} />
      <ListControlsRow
        search={ctl.search}
        onSearch={ctl.setSearch}
        searchPlaceholder="Cari kode/nama model…"
        filters={filters}
        total={list.data?.total}
        labelUnit="model"
      >
        <Select value={providerFilter} onValueChange={setProviderFilter}>
          <SelectTrigger className="w-52">
            <SelectValue aria-label="Filter provider" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Semua provider</SelectItem>
            {(opsiProvider.data ?? []).map((o) => (
              <SelectItem key={o.id} value={String(o.id)}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </ListControlsRow>

      <Card>
        <CardContent>
          <ModelGrid
            rows={rows}
            isLoading={list.isLoading}
            error={list.error}
            onRetry={() => void list.refetch()}
            sort={ctl.sort}
            onToggleSort={ctl.toggleSort}
            onHarga={(row) => setHarga({ open: true, model: row })}
            onUbah={(row) => setDialog({ open: true, row })}
            onHapus={(row) => setHapus(row)}
            onUbahStatus={(row) => void ubahStatusAksi.ubahStatus(row)}
            statusPendingId={ubahStatusAksi.idPending}
          />
          <ServerPager
            page={page}
            pageCount={totalPages}
            total={list.data?.total ?? 0}
            pageSize={DEFAULT_PAGE_SIZE}
            setPage={ctl.setPage}
            setPageSize={() => undefined}
          />
        </CardContent>
      </Card>

      <ModelForm
        key={dialog.row?.id ?? "baru"}
        open={dialog.open}
        row={dialog.row}
        onOpenChange={(open) => setDialog((s) => ({ open, row: open ? s.row : undefined }))}
        onVersiBentrok={() => setBentrok(true)}
      />

      <ModelHargaPanel
        model={harga.model}
        open={harga.open}
        onOpenChange={(open) => setHarga((s) => ({ open, model: open ? s.model : null }))}
        onVersiBentrok={() => setBentrok(true)}
      />

      <ConfirmDialog
        open={hapus !== null}
        onOpenChange={(v) => !v && setHapus(null)}
        title={`Hapus model "${hapus?.nama}"?`}
        description={`Ditolak server bila sudah dipakai mencatat pemakaian (AI-014 — nonaktifkan saja, riwayat biaya harus hidup). Versi data: ${hapus?.version ?? "-"}.`}
        pending={hapusAksi.isPending}
        onConfirm={() => {
          if (!hapus) return;
          void hapusAksi.hapus(hapus).then((ok) => {
            if (ok) {
              setHapus(null);
              setBentrok(false);
            }
          });
        }}
      />
    </div>
  );
}
