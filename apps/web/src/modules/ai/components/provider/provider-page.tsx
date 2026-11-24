"use client";

/**
 * Halaman PROVIDER AI — orkestrator satu pintu: query list + filter status
 * konfigurasi, state dialog ubah/hapus via hook aksi; grid & dialog menerima
 * data via props. Uji koneksi = aksi baris grid (toast LULUS/GAGAL di hook).
 */
import { useState } from "react";
import { Plus } from "@/components/icons";
import { PageHeader } from "@/components/shared/page-header";
import { GuardedButton } from "@/lib/ui-guard";
import { Card, CardContent } from "@/components/ui/card";
import { ServerPager } from "@/components/shared/page-size-select";
import { DEFAULT_PAGE_SIZE } from "@/lib/pagination";
import { STATUS_KONFIGURASI_AI, LABEL_STATUS_KONFIGURASI_AI } from "@nexierp/schemas";
import type { ProviderAiView } from "@nexierp/schemas";
import { ListControlsRow, type FilterSelect } from "@/components/shared/list-toolbar";
import { useListControls } from "@/components/shared/list-controls";
import { VersiBentrokBanner } from "@/components/shared/table-states";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useProviderList } from "@/modules/ai/hooks/provider-hooks";
import { useHapusProviderAksi, useUjiKoneksiProviderAksi } from "@/modules/ai/hooks/provider-aksi-hooks";
import { ProviderGrid } from "@/modules/ai/components/provider/provider-grid";
import { ProviderForm } from "@/modules/ai/components/provider/provider-form";

export function ProviderPage() {
  const ctl = useListControls();
  const [dialog, setDialog] = useState<{ open: boolean; row?: ProviderAiView }>({ open: false });
  const [hapus, setHapus] = useState<ProviderAiView | null>(null);
  const [bentrok, setBentrok] = useState(false);

  const params = {
    status: ctl.status !== "all" ? (ctl.status as (typeof STATUS_KONFIGURASI_AI)[number]) : undefined,
    page: ctl.requestedPage,
    limit: DEFAULT_PAGE_SIZE,
    sort: ctl.sort,
    search: ctl.debouncedSearch || undefined,
  };
  const list = useProviderList(params);
  const totalPages = list.data?.totalPages ?? 1;
  const page = Math.min(ctl.requestedPage, totalPages);
  const rows = list.data?.rows ?? [];

  const hapusAksi = useHapusProviderAksi({ onVersiBentrok: () => setBentrok(true) });
  const ujiAksi = useUjiKoneksiProviderAksi();

  const filters: FilterSelect[] = [
    {
      value: ctl.status,
      onValueChange: ctl.setStatus,
      options: [
        { v: "all", label: "Semua status" },
        ...STATUS_KONFIGURASI_AI.map((s) => ({ v: s, label: LABEL_STATUS_KONFIGURASI_AI[s] })),
      ],
    },
  ];

  return (
    <div>
      <PageHeader
        title="Provider LLM"
        description="Vendor LLM multi-vendor — kunci API tersimpan terenkripsi (tidak pernah tampil kembali), environment sandbox/produksi, dan uji koneksi sebelum dipakai model."
        actions={
          <GuardedButton
            permission={{ method: "POST", path: "/ai/provider" }}
            onClick={() => setDialog({ open: true })}
          >
            <Plus className="size-4" /> Tambah Provider
          </GuardedButton>
        }
      />

      <VersiBentrokBanner show={bentrok} onRefresh={() => void list.refetch()} />
      <ListControlsRow
        search={ctl.search}
        onSearch={ctl.setSearch}
        searchPlaceholder="Cari kode/nama provider…"
        filters={filters}
        total={list.data?.total}
        labelUnit="provider"
      />

      <Card>
        <CardContent>
          <ProviderGrid
            rows={rows}
            isLoading={list.isLoading}
            error={list.error}
            onRetry={() => void list.refetch()}
            sort={ctl.sort}
            onToggleSort={ctl.toggleSort}
            onUji={(row) => void ujiAksi.uji(row)}
            onUbah={(row) => setDialog({ open: true, row })}
            onHapus={(row) => setHapus(row)}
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

      <ProviderForm
        key={dialog.row?.id ?? "baru"}
        open={dialog.open}
        row={dialog.row}
        onOpenChange={(open) => setDialog((s) => ({ open, row: open ? s.row : undefined }))}
        onVersiBentrok={() => setBentrok(true)}
      />

      <ConfirmDialog
        open={hapus !== null}
        onOpenChange={(v) => !v && setHapus(null)}
        title={`Hapus provider "${hapus?.nama}"?`}
        description={`Ditolak server bila masih punya model aktif (AI-013 — pindahkan/hapus modelnya dulu). Versi data: ${hapus?.version ?? "-"}.`}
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
