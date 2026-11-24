"use client";

/**
 * Halaman Saldo Stok — read model live inv_saldo_stok (filter gudang/lokasi/
 * search/onlyBelowMin server-side), tombol Recompute (bangun ulang saldo,
 * hasil: baris dibangun + durasi), dan tab ATP checker (produkIds=1,2,3 —
 * M22/M23: ATP tidak pernah melebihi fisik − terjadwal, INV-BR14).
 */
import { useState } from "react";
import { RefreshCcw, X } from "@/components/icons";
import { PageHeader } from "@/components/shared/page-header";
import { GuardedButton } from "@/lib/ui-guard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ServerPager } from "@/components/shared/page-size-select";
import { DEFAULT_PAGE_SIZE } from "@/lib/pagination";
import { formatDate, formatIDR, formatNumber } from "@/lib/format";
import type { AtpItemView } from "@nexierp/schemas";
import { invKeys } from "@/modules/inv/api";
import { fetchSaldo } from "@/modules/inv/api/stok-api";
import { useInvList } from "@/modules/inv/hooks";
import { useAtp, useSaldoRecomputeAksi } from "@/modules/inv/hooks/stok-hooks";
import { ListControlsRow } from "@/components/shared/list-toolbar";
import { SortableHead, useListControls } from "@/components/shared/list-controls";
import { GudangPicker, LokasiPicker } from "@/modules/inv/components/picker/lokasi-picker";
import { ProdukPicker } from "@/modules/inv/components/picker/produk-picker";
import { TableFeedback, StateBlock } from "@/components/shared/table-states";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";

export function SaldoPage() {
  const [tab, setTab] = useState("saldo");
  const [recomputeOpen, setRecomputeOpen] = useState(false);

  return (
    <div>
      <PageHeader
        title="Saldo Stok"
        description="Read model per lokasi × produk × lot — qty on-hand, dipesan, tersedia (ATP), dan nilai persediaan."
        actions={
          <GuardedButton
            permission={{ method: "POST", path: "/inventory/stok/saldo/recompute" }}
            onClick={() => setRecomputeOpen(true)}
          >
            <RefreshCcw className="size-4" /> Recompute Saldo
          </GuardedButton>
        }
      />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="saldo">Saldo per Lokasi</TabsTrigger>
          <TabsTrigger value="atp">ATP Checker</TabsTrigger>
        </TabsList>
        <TabsContent value="saldo"><SaldoTab /></TabsContent>
        <TabsContent value="atp"><AtpTab /></TabsContent>
      </Tabs>

      <RecomputeDialog open={recomputeOpen} onOpenChange={setRecomputeOpen} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Tab saldo                                                           */
/* ------------------------------------------------------------------ */

function SaldoTab() {
  const ctl = useListControls();
  const [idGudang, setIdGudang] = useState<number | null>(null);
  const [idLokasi, setIdLokasi] = useState<number | null>(null);
  const [belowMin, setBelowMin] = useState(false);

  const params = {
    idGudang,
    idLokasi,
    onlyBelowMin: belowMin || undefined,
    search: ctl.debouncedSearch || undefined,
    page: ctl.requestedPage,
    limit: DEFAULT_PAGE_SIZE,
    sort: ctl.sort,
  };
  const list = useInvList(invKeys.saldo(params), () => fetchSaldo(params));
  const totalPages = list.data?.totalPages ?? 1;
  const page = Math.min(ctl.requestedPage, totalPages);
  const rows = list.data?.rows ?? [];

  return (
    <div>
      <ListControlsRow
        search={ctl.search}
        onSearch={ctl.setSearch}
        searchPlaceholder="Cari produk / lokasi / lot…"
        total={list.data?.total}
        labelUnit="baris saldo"
      >
        <GudangPicker value={idGudang} onValueChange={(v) => { setIdGudang(v); setIdLokasi(null); }} placeholder="Filter gudang…" className="w-56" />
        <LokasiPicker value={idLokasi} onValueChange={setIdLokasi} placeholder="Filter lokasi…" className="w-56" />
      </ListControlsRow>

      <div className="mb-3 flex items-center gap-2">
        <Switch id="sv-belowmin" checked={belowMin} onCheckedChange={setBelowMin} />
        <Label htmlFor="sv-belowmin" className="cursor-pointer text-sm">
          Hanya di bawah stok minimum
        </Label>
      </div>

      <Card>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Lokasi</TableHead>
                <TableHead className="hidden md:table-cell">Gudang</TableHead>
                <TableHead>Produk</TableHead>
                <TableHead className="hidden lg:table-cell">Lot</TableHead>
                <SortableHead field="qtyOnHand" sort={ctl.sort} onToggle={ctl.toggleSort} className="text-right">On-Hand</SortableHead>
                <TableHead className="text-right">Dipesan</TableHead>
                <TableHead className="text-right">Tersedia</TableHead>
                <TableHead className="hidden text-right lg:table-cell">Nilai</TableHead>
              </TableRow>
            </TableHeader>
            {list.isLoading || list.error || rows.length === 0 ? null : (
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="text-sm">
                      <span className="block font-mono font-medium">{row.kodeLokasi}</span>
                      <span className="block text-[11px] text-muted-foreground">{row.namaLokasi}</span>
                    </TableCell>
                    <TableCell className="hidden text-sm text-muted-foreground md:table-cell">{row.kodeGudang ?? "—"}</TableCell>
                    <TableCell className="text-sm">
                      <span className="block max-w-[200px] truncate">{row.namaProduk}</span>
                      <span className="block font-mono text-[11px] text-muted-foreground">{row.kodeProduk}</span>
                    </TableCell>
                    <TableCell className="hidden text-sm lg:table-cell">
                      {row.kodeLot ? (
                        <span>
                          <span className="block font-mono text-xs">{row.kodeLot}</span>
                          {row.tanggalKedaluwarsa && (
                            <span className="block text-[11px] text-muted-foreground">
                              exp {formatDate(row.tanggalKedaluwarsa)}
                            </span>
                          )}
                        </span>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="text-right text-sm font-medium">{formatNumber(row.qtyOnHand)}</TableCell>
                    <TableCell className="text-right text-sm text-muted-foreground">{formatNumber(row.qtyDipesan)}</TableCell>
                    <TableCell className="text-right text-sm">
                      <Badge variant={row.qtyTersedia <= 0 ? "destructive" : "success"}>
                        {formatNumber(row.qtyTersedia)}
                      </Badge>
                    </TableCell>
                    <TableCell className="hidden text-right text-sm lg:table-cell">
                      {formatIDR(row.nilaiPersediaan)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            )}
            <TableFeedback
              isLoading={list.isLoading}
              error={list.error}
              isEmpty={rows.length === 0}
              colSpan={8}
              onRetry={() => void list.refetch()}
              emptyTitle="Belum ada saldo stok"
              emptyDescription="Saldo terbentuk dari mutasi yang dikonfirmasi; jalankan Recompute bila perlu bangun ulang."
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
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Dialog recompute                                                    */
/* ------------------------------------------------------------------ */

function RecomputeDialog(props: { open: boolean; onOpenChange: (v: boolean) => void }) {
  // Wiring recompute (mutate + toast + error) hidup di hook aksi; dialog
  // ditutup dari HASIL aksi.
  const recompute = useSaldoRecomputeAksi();
  return (
    <ConfirmDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title="Recompute saldo stok?"
      description="Membangun ulang inv_saldo_stok dari seluruh mutasi — operasi berat pada data besar, jalankan di luar jam sibuk."
      confirmLabel="Jalankan Recompute"
      destructive={false}
      pending={recompute.isPending}
      onConfirm={() =>
        void recompute.jalankan().then((d) => {
          if (d) props.onOpenChange(false);
        })
      }
    />
  );
}

/* ------------------------------------------------------------------ */
/* Tab ATP checker                                                     */
/* ------------------------------------------------------------------ */

function AtpTab() {
  const [ids, setIds] = useState<number[]>([]);

  const atp = useAtp(ids);

  const hasil = new Map<number, AtpItemView>((atp.data ?? []).map((a) => [a.idInvProduk, a]));

  return (
    <div className="grid gap-3">
      <Card>
        <CardContent className="flex flex-wrap items-start gap-3 py-4">
          <div className="min-w-64 flex-1">
            <ProdukPicker
              value={null}
              onValueChange={(id) => {
                if (id && !ids.includes(id)) setIds((cur) => [...cur, id].slice(0, 200));
              }}
              placeholder="Tambah produk untuk cek ATP (maks 200)…"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {ids.length === 0 && <span className="text-sm text-muted-foreground">Belum ada produk dipilih.</span>}
            {ids.map((id) => (
              <Badge key={id} variant="secondary">
                #{id}
                <button
                  type="button"
                  aria-label={`Hapus produk ${id}`}
                  onClick={() => setIds((cur) => cur.filter((x) => x !== id))}
                >
                  <X className="size-3" />
                </button>
              </Badge>
            ))}
            {ids.length > 0 && (
              <Button size="sm" variant="ghost" onClick={() => setIds([])}>
                Kosongkan
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="py-2">
          <StateBlock
            isLoading={atp.isLoading}
            error={atp.error}
            isEmpty={ids.length === 0}
            onRetry={() => void atp.refetch()}
            emptyTitle="Pilih produk untuk mengecek ATP"
            emptyDescription="Available-to-Promise = fisik − terjadwal keluar; jasa tanpa jejak stok selalu tersedia."
            className="py-2"
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Produk</TableHead>
                  <TableHead className="text-right">On-Hand</TableHead>
                  <TableHead className="text-right">Dipesan</TableHead>
                  <TableHead className="text-right">Tersedia (ATP)</TableHead>
                  <TableHead className="hidden md:table-cell">Keterangan</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {ids.map((id) => {
                  const a = hasil.get(id);
                  return (
                    <TableRow key={id}>
                      <TableCell className="text-sm">
                        {a ? (
                          <>
                            <span className="block max-w-[240px] truncate">{a.namaProduk}</span>
                            <span className="block font-mono text-[11px] text-muted-foreground">{a.kodeProduk}</span>
                          </>
                        ) : (
                          <span className="text-muted-foreground">#{id}</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right text-sm">{a ? formatNumber(a.qtyOnHand) : "—"}</TableCell>
                      <TableCell className="text-right text-sm">{a ? formatNumber(a.qtyDipesan) : "—"}</TableCell>
                      <TableCell className="text-right text-sm">
                        {a ? (
                          <Badge variant={a.qtyTersedia <= 0 && !a.selaluTersedia ? "destructive" : "success"}>
                            {formatNumber(a.qtyTersedia)}
                          </Badge>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell className="hidden text-xs text-muted-foreground md:table-cell">
                        {a?.selaluTersedia ? "Jasa — selalu tersedia (tanpa jejak stok)" : ""}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </StateBlock>
        </CardContent>
      </Card>
    </div>
  );
}
