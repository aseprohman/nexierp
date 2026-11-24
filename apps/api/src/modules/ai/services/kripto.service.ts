/**
 * KriptoService modul AI — enkripsi at-rest API key provider LLM (pola
 * persis `pgw/services/kripto.service.ts`; asumsi A-02: AES-256-GCM, kunci
 * di environment server).
 *
 * Format blob tersimpan di kolom `ai_provider.api_key` (varchar(300), BUKAN
 * jsonb — satu secret string, bukan record): base64url(iv(12B) || tag(16B)
 * || ciphertext) — v1/alg implisit (satu format, satu kolom).
 * Plaintext = string API key apa adanya.
 *
 * Kunci = SHA-256("nexierp:ai-kripto:v1:" + secret); secret dibaca dari env
 * `PK_CIPHER_SECRET` (fallback `JWT_ACCESS_SECRET`) — pola persis pgw
 * (tanpa env spesifik AI). Derivasi lazy (cache per proses) supaya bootstrap
 * tidak gagal bila env baru diisi belakangan.
 *
 * WRITE-ONLY (pola PGW-BR01): nilai penuh TIDAK PERNAH keluar dari service
 * ini ke view/log/audit — konsumen hanya boleh memakai `samarkan()` atau
 * `dekripsiKunci()` untuk membuat konteks panggilan adapter (uji koneksi /
 * lengkapi). View provider hanya membawa boolean `apiKeyDisimpan`.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { ALGO, IV_LEN, KEY_LABEL_AI, PENANDA_KUNCI, TAG_LEN } from "@/modules/ai/types/kripto-types";
import { errApiKeyTidakAda } from "@/modules/ai/domain/errors";

@Injectable()
export class KriptoService {
  private cachedKey: Buffer | null = null;
  private cachedSecret: string | null = null;

  constructor(private readonly config?: ConfigService) {}

  /** Enkripsi API key plaintext (input form provider) → blob base64url. */
  enkripsiKunci(plain: string): string {
    const iv = randomBytes(IV_LEN);
    const cipher = createCipheriv(ALGO, this.kunci(), iv);
    const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    return Buffer.concat([iv, tag, ct]).toString("base64url");
  }

  /**
   * Dekripsi blob → API key plaintext — HANYA untuk konteks panggilan
   * adapter (uji koneksi / lengkapi). Blob null/kosong → null (pemanggil
   * memutuskan AI-006); blob rusak/kunci salah → 422 AI-006 (kondisi data
   * yang bisa diperbaiki: simpan ulang kunci via UI).
   */
  dekripsiKunci(blob: string | null | undefined): string | null {
    if (blob == null || blob === "") return null;
    let raw: Buffer;
    try {
      raw = Buffer.from(blob, "base64url");
    } catch {
      throw errApiKeyTidakAda(
        "Kunci tersimpan bukan base64url valid — simpan ulang API key via UI (AI-006).",
      );
    }
    if (raw.length < IV_LEN + TAG_LEN + 1) {
      throw errApiKeyTidakAda(
        "Kunci tersimpan terlalu pendek / rusak — simpan ulang API key via UI (AI-006).",
      );
    }
    const iv = raw.subarray(0, IV_LEN);
    const tag = raw.subarray(IV_LEN, IV_LEN + TAG_LEN);
    const ciphertext = raw.subarray(IV_LEN + TAG_LEN);
    try {
      const decipher = createDecipheriv(ALGO, this.kunci(), iv);
      decipher.setAuthTag(tag);
      const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString(
        "utf8",
      );
      return plain === "" ? null : plain;
    } catch {
      throw errApiKeyTidakAda(
        "Kunci tersimpan tidak bisa didekripsi (kunci kripto berubah?) — simpan ulang API key via UI (AI-006).",
      );
    }
  }

  /** Penanda view (pola BR01 — nilai tidak pernah tampil penuh): "********". */
  samarkan(): string {
    return PENANDA_KUNCI;
  }

  /** Kunci AES-256-GCM — derivasi lazy + cache per proses. */
  private kunci(): Buffer {
    const secret = this.secret();
    if (!this.cachedKey || this.cachedSecret !== secret) {
      this.cachedKey = createHash("sha256").update(KEY_LABEL_AI + secret).digest();
      this.cachedSecret = secret;
    }
    return this.cachedKey;
  }

  private secret(): string {
    const env = this.config ?? undefined;
    const secret =
      env?.get<string>("PK_CIPHER_SECRET") ??
      process.env["PK_CIPHER_SECRET"] ??
      env?.get<string>("JWT_ACCESS_SECRET") ??
      process.env["JWT_ACCESS_SECRET"];
    if (!secret) {
      throw errApiKeyTidakAda(
        "Env PK_CIPHER_SECRET (atau JWT_ACCESS_SECRET) tidak diset — API key tidak bisa diproses (AI-006).",
      );
    }
    return secret;
  }
}
