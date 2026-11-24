/**
 * Identitas perangkat tamu portal — UUID disimpan di localStorage dan
 * dikirim sebagai header `x-device-key` pada SEMUA request portal (kontrak
 * ECOM: keranjang/wishlist/pesanan tamu diikat sesi perangkat, CFG-ECOM-01).
 */

const DEVICE_KEY_STORAGE = "nexierp-portal-device-key";

function buatUuid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  // Fallback browser lama — v4-format dari Math.random (cukup unik utk sesi).
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/** Ambil (atau buat sekali) kunci perangkat. Hanya dipanggil di browser. */
export async function getDeviceKey(): Promise<string> {
  if (typeof window === "undefined") return "";
  try {
    const ada = localStorage.getItem(DEVICE_KEY_STORAGE);
    if (ada && ada.length >= 8) return ada;
    const baru = buatUuid();
    localStorage.setItem(DEVICE_KEY_STORAGE, baru);
    return baru;
  } catch {
    // localStorage bisa gagal (mode privat) — tetap kirim sesi runtime.
    return buatUuid();
  }
}
