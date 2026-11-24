"use client";

/**
 * Halaman PEMAKAIAN AI (dashboard biaya) — orkestrator satu pintu: rekap
 * KPI + filter sumber/hasil + grid ledger + tombol "Uji Panggilan" (dialog
 * via hook aksi). Ledger append-only — tanpa aksi baris/banner versi.
 */
import { useState } from "react";
import { FlaskConical } from "@/components/icons";
import { PageHeader } from "@/components/shared/page-header";
import { GuardedButton } from "@/lib/ui-guard";
import { Card, CardContent } from "@/components/ui/card";
import { ServerPager } from "@/components/shared/page-size-select";
import { DEFAULT_PAGE_SIZE } from "@/lib/pagination";
import { HASIL_PANGGILAN_AI, LABEL_HASIL_PANGGILAN_AI, SUMBER_PEMAKAIAN_AI, LABEL_SUMBER_PEMAKAIAN_AI } from "@nexierp/schemas";
import type { HasilPanggilanAi } from "@nexierp/schemas";
import { ListControlsRow, type FilterSelect } from "@/components/shared/list-toolbar";
import { useListControls } from "@/components/shared/list-controls";
import { usePemakaianList, useRekapPemakaian } from "@/modules/ai/hooks/pemakaian-hooks";
import { PemakaianKpi } from "@/modules/ai/components/pemakaian/pemakaian-kpi";
import { PemakaianGrid } from "@/modules/ai/components/pemakaian/pemakaian-grid";
import { PemakaianPanggilDialog } from "@/modules/ai/components/pemakaian/pemakaian-panggil-dialog";
import { sortPemakaianAi } from "@/modules/ai/types/pemakaian-types";

export function PemakaianPage() {
  const ctl = useListControls();
  const [sumberFilter, setSumberFilter] = useState("all");
  const [hasilFilter, setHasilFilter] = useState("all");
  const [panggilOpen, setPanggilOpen] = useState(false);

  const params = {
    sumber: sumberFilter !== "all" ? sumberFilter : undefined,
    hasil: hasilFilter !== "all" ? (hasilFilter as HasilPanggilanAi) : undefined,
    page: ctl.requestedPage,
    limit: DEFAULT_PAGE_SIZE,
    sort: sortPemakaianAi(ctl.sort),
    search: ctl.debouncedSearch || undefined,
  };
  const list = usePemakaianList(params);
  const rekap = useRekapPemakaian();
  const totalPages = list.data?.totalPages ?? 1;
  const page = Math.min(ctl.requestedPage, totalPages);
  const rows = list.data?.rows ?? [];

  const filters: FilterSelect[] = [
    {
      value: sumberFilter,
      onValueChange: setSumberFilter,
      options: [
        { v: "all", label: "Semua sumber" },
        ...SUMBER_PEMAKAIAN_AI.map((s) => ({ v: s, label: LABEL_SUMBER_PEMAKAIAN_AI[s] })),
      ],
    },
    {
      value: hasilFilter,
      onValueChange: setHasilFilter,
      options: [
        { v: "all", label: "Semua hasil" },
        ...HASIL_PANGGILAN_AI.map((h) => ({ v: h, label: LABEL_HASIL_PANGGILAN_AI[h] })),
      ],
    },
  ];

  return (
    <div>
      <PageHeader
        title="Dashboard Biaya AI"
        description="Ledger pemakaian LLM seluruh modul — biaya per panggilan (nilai uang), rekap budget bulanan per model dengan ambang alert, dan uji panggilan model."
        actions={
          <GuardedButton
            permission={{ method: "POST", path: "/ai/pemakaian/panggil" }}
            onClick={() => setPanggilOpen(true)}
          >
            <FlaskConical className="size-4" /> Uji Panggilan
          </GuardedButton>
        }
      />

      <PemakaianKpi
        rekap={rekap.data}
        isLoading={rekap.isLoading}
        error={rekap.error}
        onRetry={() => void rekap.refetch()}
      />

      <div className="mt-6" />
      <ListControlsRow
        search={ctl.search}
        onSearch={ctl.setSearch}
        searchPlaceholder="Cari model/sumber…"
        filters={filters}
        total={list.data?.total}
        labelUnit="panggilan"
      />

      <Card>
        <CardContent>
          <PemakaianGrid
            rows={rows}
            isLoading={list.isLoading}
            error={list.error}
            onRetry={() => void list.refetch()}
            sort={sortPemakaianAi(ctl.sort)}
            onToggleSort={ctl.toggleSort}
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

      <PemakaianPanggilDialog open={panggilOpen} onOpenChange={setPanggilOpen} />
    </div>
  );
}
