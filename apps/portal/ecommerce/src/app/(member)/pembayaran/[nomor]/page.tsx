/**
 * PEMBAYARAN (route `/pembayaran/[nomor]`) — status MENUNGGU_PEMBAYARAN:
 * hitung mundur kedaluwarsaBayarAt, instruksi transfer, unggah bukti
 * (buktiFileId), tombol bayar halaman vendor bila urlBayar ada, timeline. Detail
 * awal diambil server (fallback client hooks bila cookie belum terbaca SSR).
 */

import { PembayaranPanel } from "@/modules/shop/components/pembayaran/pembayaran-panel";
import { ambilPesananServer } from "@/lib/storefront";

export const dynamic = "force-dynamic";

export const metadata = { title: "Pembayaran" };

export default async function PembayaranPage({
  params,
}: {
  params: Promise<{ nomor: string }>;
}) {
  const { nomor } = await params;
  const awal = await ambilPesananServer(nomor);

  return <PembayaranPanel nomor={nomor} awal={awal} />;
}
