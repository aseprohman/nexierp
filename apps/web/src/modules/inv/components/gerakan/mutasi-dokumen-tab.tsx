"use client";

/**
 * Tab Dokumen Mutasi (patch 07, D-45) — pola penyesuaian stok: transaksi
 * berbasis DOKUMEN (header + list item), siap approval. Ajukan → MENUNGGU
 * bila CFG-INV-14 WAJIB_APPROVAL, else langsung DISETUJUI + posting baris
 * gerakan (jenis_sumber MUTASI) — eksekusinya di tab Daftar Mutasi.
 *
 * Patch 59 — "Generate dari GR PO": pilih GR PUR berstatus DITERIMA yang
 * belum dimutasi (1 GR = 1 mutasi, 409 INV-022 bila dobel) → sistem membuat
 * dokumen mutasi DRAFT PENERIMAAN (item satuan dasar + harga PO) lalu dialog
 * ubah draft terbuka otomatis; alur lanjutan = alur mutasi biasa.
 */
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Plus, WandSparkles } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TableFeedback } from "@/components/shared/table-states";
import { ServerPager } from "@/components/shared/page-size-select";
import { DEFAULT_PAGE_SIZE } from "@/lib/pagination";
import { GuardedButton } from "@/lib/ui-guard";
import { LABEL_JENIS_GERAKAN, type JenisMutasi, type MutasiDokumenView } from "@nexierp/schemas";

import { invKeys } from "@/modules/inv/api";
import { fetchMutasiDokumen } from "@/modules/inv/api/gerakan-api";
import { useInvList } from "@/modules/inv/hooks";
import { useBatalDokumenAksi } from "@/modules/inv/hooks/gerakan-mutasi-dokumen-aksi-hooks";
import { ListControlsRow } from "@/components/shared/list-toolbar";
import { SortableHead, useListControls } from "@/components/shared/list-controls";
import { StatusMutasiBadge } from "@/components/shared/status-badge";
import { AksiDokumen } from "@/modules/inv/components/gerakan/mutasi-dokumen-aksi";
import { DialogGenerateGr } from "@/modules/inv/components/gerakan/mutasi-dokumen-generate-gr";
import { DetailMutasiDialog } from "@/modules/inv/components/gerakan/mutasi-dokumen-detail";

const COLS = 7;

/** Tab Dokumen Mutasi — dipakai dua halaman dengan cakupan jenis berbeda:
 *  Mutasi InOut (PENERIMAAN+PENGIRIMAN — + Generate dari GR PO) dan Mutasi
 *  Transfer (TRANSFER_INTERNAL saja). Default tanpa batasan = perilaku lama. */
export default function DokumenMutasiTab(props: {
  /** Filter list dokumen — jenis koma-terpisah (filter[jenis] multi backend). */
  jenisFilter?: string;
  /** Opsi jenis pada halaman form entry — dibatasi pemilik halaman. */
  jenisOptions?: readonly JenisMutasi[];
  /** Tampilkan tombol Generate dari GR PO (patch 59 — hasil = PENERIMAAN;
   *  hanya relevan di halaman InOut). */
  denganGenerateGr?: boolean;
  /** Basis URL halaman form entry (…/form) — Buat/Ubah/hasil Generate
   *  melompat ke sana membawa token (pola detail pemasok PUR). */
  formHref: string;
}) {
  const ctl = useListControls();
  const router = useRouter();
  const [dialogGr, setDialogGr] = useState(false);
  const [detail, setDetail] = useState<MutasiDokumenView | null>(null);
  const [batal, setBatal] = useState<MutasiDokumenView | null>(null);

  const params = {
    jenis: props.jenisFilter,
    status: ctl.status !== "all" ? ctl.status : undefined,
    search: ctl.debouncedSearch || undefined,
    page: ctl.requestedPage,
    limit: DEFAULT_PAGE_SIZE,
    sort: ctl.sort,
  };
  const list = useInvList(invKeys.mutasi(params), () => fetchMutasiDokumen(params));
  const totalPages = list.data?.totalPages ?? 1;
  const page = Math.min(ctl.requestedPage, totalPages);
  const rows = list.data?.rows ?? [];

  const segarkan = () => {
    void list.refetch();
    void ctl.setPage(1);
  };

  return (
    <>
      <ListControlsRow
        search={ctl.search}
        onSearch={ctl.setSearch}
        searchPlaceholder="Cari kode dokumen…"
        filters={[
          {
            value: ctl.status,
            onValueChange: ctl.setStatus,
            options: [
              { v: "all", label: "Semua status" },
              { v: "DRAFT", label: "Draft" },
              { v: "MENUNGGU_PERSETUJUAN", label: "Menunggu Persetujuan" },
              { v: "DISETUJUI", label: "Disetujui" },
              { v: "DITOLAK", label: "Ditolak" },
              { v: "DIBATALKAN", label: "Dibatalkan" },
            ],
          },
        ]}
        total={list.data?.total}
        labelUnit="dokumen"
      >
        <GuardedButton
          permission={{ method: "POST", path: "/inventory/operasi/mutasi" }}
          onClick={() => router.push(`${props.formHref}/baru`)}
        >
          <Plus className="size-4" /> Buat Dokumen
        </GuardedButton>
        {props.denganGenerateGr && (
          <GuardedButton
            permission={{ method: "POST", path: "/inventory/operasi/mutasi/dari-gr" }}
            onClick={() => setDialogGr(true)}
          >
            <WandSparkles className="size-4" /> Generate dari GR PO
          </GuardedButton>
        )}
      </ListControlsRow>

      <Card>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">Aksi</TableHead>
                <SortableHead field="kode" sort={ctl.sort} onToggle={ctl.toggleSort}>Kode</SortableHead>
                <TableHead>Jenis</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden md:table-cell">Tanggal</TableHead>
                <TableHead className="hidden lg:table-cell">Penyusun</TableHead>
                <TableHead className="text-right">Gerakan</TableHead>
              </TableRow>
            </TableHeader>
            {list.isLoading || list.error || rows.length === 0 ? null : (
              <TableBody>
                {rows.map((dok) => (
                  <TableRow key={dok.id}>
                    <TableCell>
                      <AksiDokumen
                        dok={dok}
                        onBatal={() => setBatal(dok)}
                        onDetail={(r) => setDetail(r)}
                        onEdit={(r) => router.push(`${props.formHref}/${r.token}`)}
                        segarkan={segarkan}
                      />
                    </TableCell>
                    <TableCell className="font-mono text-sm font-medium">
                      {dok.kode}
                      {/* Patch 59 — chip sumber GR (tooltip penjelasan). */}
                      {dok.idPurPenerimaan != null && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span tabIndex={0} className="mt-0.5 block w-fit">
                              <Badge variant="outline" className="font-mono text-[10px]">
                                GR {dok.nomorGr ?? "—"} · {dok.nomorPo ?? "—"}
                              </Badge>
                            </span>
                          </TooltipTrigger>
                          <TooltipContent>Digenerate dari Goods Receipt PUR</TooltipContent>
                        </Tooltip>
                      )}
                    </TableCell>
                    <TableCell className="text-sm">{LABEL_JENIS_GERAKAN[dok.jenis]}</TableCell>
                    <TableCell><StatusMutasiBadge status={dok.status} /></TableCell>
                    <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                      {new Date(dok.tanggalDokumen).toLocaleDateString("id-ID")}
                    </TableCell>
                    <TableCell className="hidden text-sm text-muted-foreground lg:table-cell">
                      {dok.namaPenyusun ?? "—"}
                    </TableCell>
                    <TableCell className="text-right text-sm font-medium tabular-nums">
                      {dok.jumlahGerakanDiposting}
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
              onRetry={() => void list.refetch()}
              emptyTitle="Belum ada dokumen mutasi"
              emptyDescription="Buat dokumen (header + item), lalu ajukan — baris gerakan diposting otomatis saat disetujui."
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

      <DialogGenerateGr
        key={dialogGr ? "gr-open" : "gr-closed"}
        open={dialogGr}
        onOpenChange={setDialogGr}
        onSelesai={segarkan}
        onGenerated={(dok) => router.push(`${props.formHref}/${dok.token}`)}
      />
      <DetailMutasiDialog dok={detail} onOpenChange={(v) => !v && setDetail(null)} />
      <BatalDokumenDialog dok={batal} onOpenChange={(v) => !v && setBatal(null)} onSelesai={segarkan} />
    </>
  );
}

/* Dialog batal dokumen — alasan wajib (INV-005). */
function BatalDokumenDialog(props: {
  dok: MutasiDokumenView | null;
  onOpenChange: (v: boolean) => void;
  onSelesai: () => void;
}) {
  const [alasan, setAlasan] = useState("");
  const aksi = useBatalDokumenAksi();
  const onBatalDok = async () => {
    const ok = await aksi.submit(props.dok!.id, alasan);
    if (ok) {
      props.onSelesai();
      props.onOpenChange(false);
      setAlasan("");
    }
  };
  return (
    <Dialog open={props.dok !== null} onOpenChange={props.onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Batal dokumen {props.dok?.kode}?</DialogTitle>
          <DialogDescription>Alasan pembatalan wajib (INV-005).</DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor="md-batal">Alasan</Label>
          <Input id="md-batal" value={alasan} onChange={(e) => setAlasan(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => props.onOpenChange(false)}>Tutup</Button>
          <Button
            variant="destructive"
            disabled={alasan.trim().length < 3 || aksi.isPending}
            onClick={onBatalDok}
          >
            {aksi.isPending ? "Memproses…" : "Batalkan Dokumen"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
