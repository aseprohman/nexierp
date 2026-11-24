"use client";

/* Aksi per status — guard izin endpoint masing-masing. */
import { Check, Eye, Pencil, Send, X } from "@/components/icons";
import { RowActionsDropdown } from "@/components/shared/row-actions";
import type { MutasiDokumenView } from "@nexierp/schemas";
import { useDokumenAksi } from "@/modules/inv/hooks/gerakan-mutasi-dokumen-aksi-hooks";

export function AksiDokumen(props: {
  dok: MutasiDokumenView;
  onBatal: () => void;
  onDetail: (dok: MutasiDokumenView) => void;
  onEdit: (dok: MutasiDokumenView) => void;
  segarkan: () => void;
}) {
  const aksi = useDokumenAksi({ onSelesai: props.segarkan });

  if (props.dok.status === "DRAFT") {
    return (
      <RowActionsDropdown
        row={props.dok}
        label={props.dok.kode}
        actions={[
          {
            label: "Detail",
            icon: Eye,
            onSelect: (r) => props.onDetail(r),
          },
          {
            label: "Ubah",
            icon: Pencil,
            permission: { method: "PATCH", path: `/inventory/operasi/mutasi/${props.dok.id}` },
            onSelect: (r) => props.onEdit(r),
          },
          {
            label: "Ajukan",
            icon: Send,
            disabled: aksi.isPendingAjukan,
            onSelect: (r) => aksi.onAjukan(r),
          },
          {
            label: "Batal",
            icon: X,
            destructive: true,
            separatorBefore: true,
            onSelect: () => props.onBatal(),
          },
        ]}
      />
    );
  }
  if (props.dok.status === "MENUNGGU_PERSETUJUAN") {
    return (
      <RowActionsDropdown
        row={props.dok}
        label={props.dok.kode}
        actions={[
          {
            label: "Detail",
            icon: Eye,
            onSelect: (r) => props.onDetail(r),
          },
          {
            label: "Setujui",
            icon: Check,
            permission: { method: "POST", path: `/inventory/operasi/mutasi/${props.dok.id}/keputusan` },
            disabled: aksi.isPendingSetujui,
            onSelect: (r) => aksi.onSetujui(r),
          },
          {
            label: "Tolak",
            icon: X,
            destructive: true,
            disabled: aksi.isPendingTolak,
            onSelect: (r) => aksi.onTolak(r),
          },
          {
            label: "Batal",
            icon: X,
            destructive: true,
            separatorBefore: true,
            onSelect: () => props.onBatal(),
          },
        ]}
      />
    );
  }
  // Status final — hanya lihat detail (items + kolom Harga PO).
  return (
    <RowActionsDropdown
      row={props.dok}
      label={props.dok.kode}
      actions={[
        {
          label: "Detail",
          icon: Eye,
          onSelect: (r) => props.onDetail(r),
        },
      ]}
    />
  );
}
