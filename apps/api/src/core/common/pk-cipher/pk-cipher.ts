/**
 * PK Cipher — penyamaran nilai primary key autoincrement agar aman
 * dipakai di browser (id sequential tidak terlihat sebagai angka polos).
 *
 * Bentuk token : base64url( iv(12B) || authTag(16B) || ciphertext )
 * Algoritma    : AES-256-GCM (authenticated encryption — token yang
 *                dimanipulasi di browser GAGAL dekripsi, bukan hasil liar).
 * Kunci        : SHA-256("nexierp:pk-cipher:v1:" + PK_CIPHER_SECRET) —
 *                fallback JWT_ACCESS_SECRET bila PK_CIPHER_SECRET tidak
 *                diset; gagal cepat bila keduanya kosong.
 *
 * Pemakaian:
 *   const cipher = pkCipher(env);
 *   const token  = cipher.encryptId(row.id);   // → kirim ke browser
 *   const id     = cipher.decryptId(token);    // → terima dari browser
 *   cipher.tryDecryptId(token)                 // → null bila token rusak
 *
 * Token sengaja berbeda setiap pemanggilan (IV acak) — tidak bisa dipakai
 * untuk menghitung urutan/id tetangga; kesamaan dua token TIDAK menyiratkan
 * kesamaan id. Untuk lookup, selalu dekripsi dulu di server.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { ConfigService } from "@nestjs/config";

const ALGO = "aes-256-gcm";
const IV_LEN = 12;
const TAG_LEN = 16;
const KEY_LABEL = "nexierp:pk-cipher:v1:";

/** Kesalahan dekripsi/encoding token PK — dilempar `decryptId`. */
export class PkCipherError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PkCipherError";
  }
}

function readEnv(config: ConfigService | undefined, key: string): string | undefined {
  return (config?.get<string>(key) ?? process.env[key]) || undefined;
}

/** Secret kunci cipher — PK_CIPHER_SECRET, fallback JWT_ACCESS_SECRET. */
export function pkCipherSecret(config?: ConfigService): string {
  const secret = readEnv(config, "PK_CIPHER_SECRET") ?? readEnv(config, "JWT_ACCESS_SECRET");
  if (!secret) {
    throw new Error("Environment PK_CIPHER_SECRET (atau JWT_ACCESS_SECRET) tidak diset");
  }
  return secret;
}

function deriveKey(secret: string): Buffer {
  return createHash("sha256").update(KEY_LABEL + secret).digest();
}

function uintToBuffer(value: number | bigint): Buffer {
  let v = BigInt(value);
  if (v < 0n) throw new PkCipherError("PK negatif tidak didukung");
  if (v > BigInt(Number.MAX_SAFE_INTEGER)) throw new PkCipherError("PK melebihi batas aman Number");
  const bytes: number[] = [];
  do {
    bytes.unshift(Number(v & 0xffn));
    v >>= 8n;
  } while (v > 0n);
  return Buffer.from(bytes);
}

function bufferToUint(buf: Buffer): number {
  let v = 0n;
  for (const b of buf) v = (v << 8n) | BigInt(b);
  const num = Number(v);
  if (num > Number.MAX_SAFE_INTEGER) throw new PkCipherError("PK melebihi batas aman Number");
  return num;
}

export class PkCipher {
  private readonly key: Buffer;

  constructor(secret: string) {
    if (!secret || typeof secret !== "string") {
      throw new Error("PkCipher butuh secret non-kosong");
    }
    this.key = deriveKey(secret);
  }

  /** PK autoincrement → token base64url (beda setiap pemanggilan). */
  encryptId(id: number | bigint): string {
    if (!Number.isFinite(Number(id)) || Number(id) <= 0) {
      throw new PkCipherError(`PK tidak valid: ${id}`);
    }
    const iv = randomBytes(IV_LEN);
    const cipher = createCipheriv(ALGO, this.key, iv);
    const ct = Buffer.concat([cipher.update(uintToBuffer(id)), cipher.final()]);
    const tag = cipher.getAuthTag();
    return Buffer.concat([iv, tag, ct]).toString("base64url");
  }

  /** Token → PK asli. Melempar PkCipherError bila token rusak/palsu. */
  decryptId(token: string): number {
    let raw: Buffer;
    try {
      raw = Buffer.from(token, "base64url");
    } catch {
      throw new PkCipherError("Token bukan base64url valid");
    }
    if (raw.length < IV_LEN + TAG_LEN + 1) {
      throw new PkCipherError("Token terlalu pendek");
    }
    const iv = raw.subarray(0, IV_LEN);
    const tag = raw.subarray(IV_LEN, IV_LEN + TAG_LEN);
    const ct = raw.subarray(IV_LEN + TAG_LEN);
    try {
      const decipher = createDecipheriv(ALGO, this.key, iv);
      decipher.setAuthTag(tag);
      return bufferToUint(Buffer.concat([decipher.update(ct), decipher.final()]));
    } catch {
      throw new PkCipherError("Token tidak valid (salah kunci atau dimanipulasi)");
    }
  }

  /** Token → PK, atau null bila token tidak valid (untuk input browser). */
  tryDecryptId(token: string): number | null {
    try {
      return this.decryptId(token);
    } catch {
      return null;
    }
  }
}

let cached: PkCipher | null = null;
let cachedSecret: string | null = null;

/** Instance bersama per proses (kunci turunan di-cache). */
export function pkCipher(config?: ConfigService): PkCipher {
  const secret = pkCipherSecret(config);
  if (!cached || cachedSecret !== secret) {
    cached = new PkCipher(secret);
    cachedSecret = secret;
  }
  return cached;
}
