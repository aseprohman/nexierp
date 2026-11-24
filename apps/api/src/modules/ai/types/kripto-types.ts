/**
 * Konstanta & bentuk data kripto modul AI (aturan bentuk — lahir di types/,
 * bukan level service). Murni data literal — tanpa Nest/Drizzle/DB. Konteks:
 * enkripsi at-rest API key provider LLM (AES-256-GCM, kunci di environment
 * server; kolom `ai_provider.api_key` varchar(300) berisi SATU blob string
 * base64url(iv(12B)||tag(16B)||ciphertext) — berbeda dari PGW yang memakai
 * jsonb record).
 */

/** Algoritma cipher — selalu AES-256-GCM. */
export const ALGO = "aes-256-gcm";

/** Panjang IV (byte) — 12 (standar GCM). */
export const IV_LEN = 12;

/** Panjang auth tag (byte) — 16. */
export const TAG_LEN = 16;

/** Label derivasi kunci — domain-split agar tak silang dengan pk-cipher/pgw/shp. */
export const KEY_LABEL_AI = "nexierp:ai-kripto:v1:";

/** Penanda penyamaran (pola BR01 — nilai tidak pernah tampil penuh). */
export const PENANDA_KUNCI = "********";
