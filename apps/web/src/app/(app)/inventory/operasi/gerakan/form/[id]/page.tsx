"use client";

import { useParams } from "next/navigation";
import { DokumenMutasiForm } from "@/modules/inv/components/gerakan/mutasi-dokumen-form";

/** Form entry dokumen Mutasi Transfer — id = "baru" | token terenkripsi
 * (pk-cipher, pola detail pemasok PUR); jenis terkunci Transfer Internal. */
export default function Page() {
  const params = useParams<{ id: string }>();
  return (
    <DokumenMutasiForm
      id={params.id}
      jenisOptions={["TRANSFER_INTERNAL"]}
      jenisAwal="TRANSFER_INTERNAL"
      judul="Dokumen Mutasi Transfer"
      deskripsi="Header + item dokumen transfer antar lokasi internal — ajukan untuk approval, baris gerakan diposting saat disetujui."
      backHref="/inventory/operasi/gerakan"
    />
  );
}
