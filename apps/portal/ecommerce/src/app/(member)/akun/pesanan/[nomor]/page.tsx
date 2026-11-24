/**
 * DETAIL PESANAN (route `/pesanan/[nomor]`) — item + timeline riwayat +
 * resi/tracking + aksi batal / konfirmasi-terima / refund / tulis ulasan.
 */

import { PesananDetail } from "@/modules/shop/components/pesanan/pesanan-detail";

export const metadata = { title: "Detail Pesanan" };

export default async function PesananDetailPage({
  params,
}: {
  params: Promise<{ nomor: string }>;
}) {
  const { nomor } = await params;
  return <PesananDetail nomor={nomor} />;
}
