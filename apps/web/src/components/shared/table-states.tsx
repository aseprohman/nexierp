"use client";

/**
 * Keadaan list modul INV — skeleton memuat, error + coba lagi, dan empty
 * state untuk semua tabel (wajib tiga keadaan per kartu/chart/tabel).
 */
import { RefreshCcw } from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  TableBody,
  TableCell,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { apiErrorMessage, isVersiBentrok } from "@/components/shared/api-error";

/** Baris skeleton tabel (mengikuti jumlah kolom). */
function SkeletonRows({ colSpan, rows }: { colSpan: number; rows: number }) {
  return Array.from({ length: rows }).map((_, i) => (
    <TableRow key={i}>
      <TableCell colSpan={colSpan}>
        <Skeleton className="h-8 w-full" />
      </TableCell>
    </TableRow>
  ));
}

/** Baris pesan error + tombol coba lagi (di dalam tabel). */
function ErrorRows({
  colSpan,
  error,
  onRetry,
}: {
  colSpan: number;
  error: unknown;
  onRetry: () => void;
}) {
  return (
    <TableRow>
      <TableCell colSpan={colSpan}>
        <div className="flex flex-col items-center gap-2 py-8 text-center">
          <p className="text-sm font-medium text-destructive">
            Gagal memuat data
          </p>
          <p className="max-w-md text-xs text-muted-foreground">
            {apiErrorMessage(error)}
          </p>
          <Button variant="outline" size="sm" onClick={onRetry}>
            <RefreshCcw className="size-3.5" /> Coba lagi
          </Button>
        </div>
      </TableCell>
    </TableRow>
  );
}

/**
 * Tiga keadaan list dalam bentuk baris tabel — render di dalam <TableBody>.
 * Bila data siap & tidak kosong, tidak merender apa pun (children lanjut).
 */
export function TableFeedback(props: {
  isLoading: boolean;
  error: unknown;
  isEmpty: boolean;
  colSpan: number;
  onRetry: () => void;
  emptyTitle: string;
  emptyDescription?: string;
  skeletonRows?: number;
}) {
  if (props.isLoading) {
    return (
      <TableBody>
        <SkeletonRows
          colSpan={props.colSpan}
          rows={props.skeletonRows ?? 6}
        />
      </TableBody>
    );
  }
  if (props.error) {
    return (
      <TableBody>
        <ErrorRows colSpan={props.colSpan} error={props.error} onRetry={props.onRetry} />
      </TableBody>
    );
  }
  if (props.isEmpty) {
    return (
      <TableBody>
        <TableRow>
          <TableCell colSpan={props.colSpan}>
            <div className="flex flex-col items-center gap-1 py-10 text-center">
              <p className="text-sm font-semibold">{props.emptyTitle}</p>
              {props.emptyDescription && (
                <p className="max-w-sm text-xs text-muted-foreground">
                  {props.emptyDescription}
                </p>
              )}
            </div>
          </TableCell>
        </TableRow>
      </TableBody>
    );
  }
  return null;
}

/** Kartu keadaan non-tabel (memuat / error / kosong) — dashboard, tab laporan. */
export function StateBlock(props: {
  isLoading: boolean;
  error: unknown;
  isEmpty: boolean;
  onRetry: () => void;
  emptyTitle: string;
  emptyDescription?: string;
  children: React.ReactNode;
  className?: string;
}) {
  if (props.isLoading) {
    return (
      <div className={props.className ?? "space-y-3 py-6"}>
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    );
  }
  if (props.error) {
    return (
      <div className="flex flex-col items-center gap-2 py-8 text-center">
        <p className="text-sm font-medium text-destructive">Gagal memuat data</p>
        <p className="max-w-md text-xs text-muted-foreground">
          {apiErrorMessage(props.error)}
        </p>
        <Button variant="outline" size="sm" onClick={props.onRetry}>
          <RefreshCcw className="size-3.5" /> Coba lagi
        </Button>
      </div>
    );
  }
  if (props.isEmpty) {
    return (
      <div className="flex flex-col items-center gap-1 py-10 text-center">
        <p className="text-sm font-semibold">{props.emptyTitle}</p>
        {props.emptyDescription && (
          <p className="max-w-sm text-xs text-muted-foreground">
            {props.emptyDescription}
          </p>
        )}
      </div>
    );
  }
  return <>{props.children}</>;
}

/** Banner 409 VERSI_BENTROK — data berubah di server, tawarkan muat ulang. */
export function VersiBentrokBanner(props: {
  show: boolean;
  onRefresh: () => void;
}) {
  if (!props.show) return null;
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
      <span>
        Data sudah diubah oleh pengguna lain (versi bentrok). Muat ulang untuk
        melihat kondisi terbaru sebelum mencoba lagi.
      </span>
      <Button size="sm" variant="outline" onClick={props.onRefresh}>
        <RefreshCcw className="size-3.5" /> Muat ulang
      </Button>
    </div>
  );
}

/**
 * Banner 409 INV-019 LANGKAH_BELUM_SELESAI — konfirmasi gerakan ditolak
 * karena picking dokumennya belum mencapai langkah akhir; arahkan ke tab
 * Picking untuk memajukan tahapnya dulu.
 */
export function LangkahBelumSelesaiBanner(props: {
  show: boolean;
  onOpenPicking?: () => void;
}) {
  if (!props.show) return null;
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
      <span>
        INV-019 LANGKAH_BELUM_SELESAI — picking dokumen ini belum berada di
        langkah akhir. Majukan tahap picking terlebih dahulu, lalu konfirmasi
        ulang gerakannya.
      </span>
      {props.onOpenPicking && (
        <Button size="sm" variant="outline" onClick={props.onOpenPicking}>
          Buka tab Picking
        </Button>
      )}
    </div>
  );
}

export { isVersiBentrok };
