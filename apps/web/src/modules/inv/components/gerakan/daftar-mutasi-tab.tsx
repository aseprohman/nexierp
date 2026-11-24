"use client";

/**
 * Tab Daftar Mutasi — DIPAKAI DUA HALAMAN dengan cakupan jenis berbeda:
 *  - Mutasi InOut: jenisOptions [PENERIMAAN, PENGIRIMAN] (sub-tab pilihan);
 *  - Mutasi Transfer: [TRANSFER_INTERNAL] (satu opsi = tanpa tab, terkunci).
 * Isi dipindah verbatim dari gerakan-page lama: konfirmasi parsial (SEBAGIAN)
 * sampai tuntas (SELESAI), reservasi stok, batal, banner versi bentrok &
 * langkah belum selesai. Tab Dokumen Mutasi = komponen terpisah
 * (mutasi-dokumen-tab.tsx) — pemilik halaman membatasi jenisnya.
 */
import { useState } from "react";

import { Check, Ban, ShieldCheck, Unlock } from "@/components/icons";
import { RowActionsDropdown } from "@/components/shared/row-actions";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ServerPager } from "@/components/shared/page-size-select";
import { DEFAULT_PAGE_SIZE } from "@/lib/pagination";
import { formatDate, formatNumber } from "@/lib/format";
import {
  LABEL_JENIS_GERAKAN,
  LABEL_STATUS_GERAKAN,
  STATUS_GERAKAN,
  type GerakanStokView,
  type JenisGerakan,
} from "@nexierp/schemas";
import { invKeys } from "@/modules/inv/api";
import { fetchGerakan } from "@/modules/inv/api/gerakan-api";
import { useInvList } from "@/modules/inv/hooks";
import { useGerakanReservasiAksi } from "@/modules/inv/hooks/gerakan-aksi-hooks";
import { ListControlsRow } from "@/components/shared/list-toolbar";
import { SortableHead, useListControls } from "@/components/shared/list-controls";
import {
  JenisGerakanBadge,
  StatusGerakanBadge,
} from "@/components/shared/status-badge";
import {
  LangkahBelumSelesaiBanner,
  TableFeedback,
  VersiBentrokBanner,
} from "@/components/shared/table-states";
import { BatalDialog, KonfirmasiDialog } from "@/modules/inv/components/gerakan/gerakan-aksi";

const COLS = 8;
/** Status terbuka = masih bisa dikonfirmasi/dibatalkan (bukan SELESAI/BATAL). */
const STATUS_TERBUKA = new Set(["DRAFT", "MENUNGGU_STOK", "TERJADWAL", "SEBAGIAN"]);

export default function DaftarMutasiTab(props: {
  /** Opsi jenis pada sub-tab — satu opsi = tanpa tab (cakupan terkunci). */
  jenisOptions: readonly JenisGerakan[];
  jenisDefault: JenisGerakan;
  labelUnit?: string;
}) {
  const ctl = useListControls();
  const [jenis, setJenis] = useState<JenisGerakan>(props.jenisDefault);
  const [konfirmasi, setKonfirmasi] = useState<GerakanStokView | null>(null);
  const [batal, setBatal] = useState<GerakanStokView | null>(null);
  const [bentrok, setBentrok] = useState(false);
  const [banner19, setBanner19] = useState(false);
  // Status reservasi & tahap langkah dibaca LANGSUNG dari data
  // (GerakanStokView.reservasi / .langkah / .totalLangkah — patch kontrak);
  // hook reservasi/batal-reservasi meng-invalidasi list → badge menyegarkan sendiri.

  const params = {
    jenis,
    status: ctl.status !== "all" ? ctl.status : undefined,
    search: ctl.debouncedSearch || undefined,
    page: ctl.requestedPage,
    limit: DEFAULT_PAGE_SIZE,
    sort: ctl.sort,
  };
  const list = useInvList(invKeys.gerakan(params), () => fetchGerakan(params));
  const totalPages = list.data?.totalPages ?? 1;
  const page = Math.min(ctl.requestedPage, totalPages);
  const rows = list.data?.rows ?? [];

  const aksiReservasi = useGerakanReservasiAksi();

  const muatUlang = () => {
    setBentrok(false);
    void list.refetch();
  };

  return (
    <div>
      <VersiBentrokBanner show={bentrok} onRefresh={muatUlang} />
      <LangkahBelumSelesaiBanner show={banner19} />

      {props.jenisOptions.length > 1 && (
        <Tabs value={jenis} onValueChange={(v) => setJenis(v as JenisGerakan)} className="mb-3">
          <TabsList className="flex w-full flex-wrap">
            {props.jenisOptions.map((j) => (
              <TabsTrigger key={j} value={j}>{LABEL_JENIS_GERAKAN[j]}</TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      )}

      <ListControlsRow
        search={ctl.search}
        onSearch={ctl.setSearch}
        searchPlaceholder="Cari nomor dokumen / produk…"
        filters={[
          {
            value: ctl.status,
            onValueChange: ctl.setStatus,
            options: [
              { v: "all", label: "Semua status" },
              // TERBUKA — pseudo-filter backend: semua status non-final (worklist).
              { v: "TERBUKA", label: "Terbuka (belum tuntas)" },
              ...STATUS_GERAKAN.map((s) => ({ v: s, label: LABEL_STATUS_GERAKAN[s] })),
            ],
          },
        ]}
        total={list.data?.total}
        labelUnit={props.labelUnit ?? "mutasi"}
      />

      <Card>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">Aksi</TableHead>
                <SortableHead field="nomorDokumen" sort={ctl.sort} onToggle={ctl.toggleSort}>Nomor</SortableHead>
                <TableHead>Jenis</TableHead>
                <TableHead>Produk</TableHead>
                <TableHead className="text-right">Qty (selesai/diminta)</TableHead>
                <TableHead className="hidden lg:table-cell">Sumber → Tujuan</TableHead>
                <TableHead className="hidden md:table-cell">Jadwal</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            {list.isLoading || list.error || rows.length === 0 ? null : (
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      {STATUS_TERBUKA.has(row.status) && (
                        <RowActionsDropdown
                          row={row}
                          label={row.nomorDokumen}
                          actions={[
                            {
                              label: "Konfirmasi",
                              icon: Check,
                              permission: { method: "POST", path: `/inventory/operasi/gerakan/${row.id}/konfirmasi` },
                              onSelect: (r) => setKonfirmasi(r),
                            },
                            {
                              label: row.reservasi === "TERRESERVASI" ? "Lepas reservasi" : "Reservasi stok",
                              icon: row.reservasi === "TERRESERVASI" ? Unlock : ShieldCheck,
                              permission: { method: "POST", path: `/inventory/operasi/gerakan/${row.id}/reservasi` },
                              disabled: aksiReservasi.isPending,
                              onSelect: (r) => aksiReservasi.toggleReservasi(r),
                            },
                            {
                              label: "Batal",
                              icon: Ban,
                              destructive: true,
                              separatorBefore: true,
                              permission: { method: "POST", path: `/inventory/operasi/gerakan/${row.id}/batal` },
                              onSelect: (r) => setBatal(r),
                            },
                          ]}
                        />
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-sm font-medium">
                      {row.nomorDokumen}
                      {row.kodeLot && (
                        <span className="block text-[11px] text-muted-foreground">Lot {row.kodeLot}</span>
                      )}
                      {row.totalLangkah > 1 && (
                        <span className="block text-[11px] text-muted-foreground">
                          Tahap {row.langkah}/{row.totalLangkah}
                        </span>
                      )}
                    </TableCell>
                    <TableCell><JenisGerakanBadge jenis={row.jenis} /></TableCell>
                    <TableCell>
                      <span className="block max-w-[180px] truncate text-sm">{row.namaProduk}</span>
                      <span className="block font-mono text-[11px] text-muted-foreground">{row.kodeProduk}</span>
                    </TableCell>
                    <TableCell className="text-right text-sm">
                      <Badge variant={row.qtySelesai >= row.qtyDiminta ? "success" : "secondary"}>
                        {formatNumber(row.qtySelesai)}/{formatNumber(row.qtyDiminta)} {row.kodeUnit}
                      </Badge>
                    </TableCell>
                    <TableCell className="hidden text-sm text-muted-foreground lg:table-cell">
                      {row.kodeLokasiSumber} → {row.kodeLokasiTujuan}
                    </TableCell>
                    <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                      {formatDate(row.tanggalJadwal)}
                    </TableCell>
                    <TableCell>
                      <StatusGerakanBadge status={row.status} />
                      {row.reservasi === "TERRESERVASI" && (
                        <Badge variant="warning" className="ml-1">Terreservasi</Badge>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            )}
            <TableFeedback
              isLoading={list.isLoading}
              error={list.error}
              isEmpty={rows.length === 0}
              colSpan={COLS}
              onRetry={muatUlang}
              emptyTitle="Tidak ada mutasi"
              emptyDescription="Mutasi terbentuk dari dokumen yang disetujui atau modul sumber; saring status untuk melihat antrian."
            />
          </Table>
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

      <KonfirmasiDialog
        gerakan={konfirmasi}
        onOpenChange={(open) => !open && setKonfirmasi(null)}
        onVersiBentrok={() => {
          setKonfirmasi(null);
          setBentrok(true);
        }}
        onLangkahBelumSelesai={() => {
          setKonfirmasi(null);
          setBanner19(true);
        }}
      />
      <BatalDialog
        gerakan={batal}
        onOpenChange={(open) => !open && setBatal(null)}
        onVersiBentrok={() => {
          setBatal(null);
          setBentrok(true);
        }}
      />
    </div>
  );
}
