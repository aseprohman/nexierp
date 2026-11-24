import type { MetadataRoute } from "next";

/** robots portal — izinkan publik, larang area member & transaksi. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/produk"],
        disallow: ["/akun", "/checkout", "/pembayaran", "/keranjang", "/masuk", "/daftar", "/lupa-sandi", "/reset-sandi"],
      },
    ],
  };
}
