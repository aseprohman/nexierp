"use client";

/**
 * Halaman MUTASI TRANSFER — pindah antar lokasi internal saja (TRANSFER_
 * INTERNAL terkunci). Pemecahan Mutasi Barang (keputusan pemilik 2026-11-16):
 * jenis penerimaan/pengiriman pindah ke halaman Mutasi InOut; jenis scrap &
 * penyesuaian dihapus dari halaman ini (penyesuaian punya halaman & approval
 * sendiri — SoD INV-BR04; produksi menunggu modul produksi). Dokumen mutasi
 * di sini ber-opsi Transfer Internal saja tanpa Generate GR (penerimaan).
 */
import { useState } from "react";

import { PageHeader } from "@/components/shared/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import DaftarMutasiTab from "@/modules/inv/components/gerakan/daftar-mutasi-tab";
import DokumenMutasiTab from "@/modules/inv/components/gerakan/mutasi-dokumen-tab";

export function GerakanPage() {
  const [tab, setTab] = useState("daftar");

  return (
    <div>
      <PageHeader
        title="Mutasi Transfer"
        description="Pindah stok antar lokasi internal (antar gudang/rak/cabang): daftar mutasi & dokumen mutasi ber-approval — jenis terkunci Transfer Internal."
      />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-3">
          <TabsTrigger value="daftar">Daftar Mutasi</TabsTrigger>
          <TabsTrigger value="dokumen">Dokumen Mutasi</TabsTrigger>
        </TabsList>
        <TabsContent value="daftar">
          <DaftarMutasiTab
            jenisOptions={["TRANSFER_INTERNAL"]}
            jenisDefault="TRANSFER_INTERNAL"
          />
        </TabsContent>
        <TabsContent value="dokumen">
          <DokumenMutasiTab
            jenisFilter="TRANSFER_INTERNAL"
            jenisOptions={["TRANSFER_INTERNAL"]}
            formHref="/inventory/operasi/gerakan/form"
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
