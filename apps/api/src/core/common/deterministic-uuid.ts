/**
 * UUID v5 deterministik untuk kolom `entity_id` bertipe uuid di PostgreSQL.
 *
 * Sebagian kecil tabel Tier A memakai `entity_id` sebagai KUNCI IDEMPOTENSI
 * deterministik (upsert `onConflictDoUpdate` target `entity_id`, kolom
 * UNIQUE). Kunci komposit lama (`order::no`, `att-<emp>-<date>`, …) tidak
 * valid lagi pada kolom uuid — derivasi diganti UUID v5 (SHA-1, RFC 9562)
 * atas namespace tetap + kunci natural, sehingga:
 *   - nilai SELALU uuid valid (tidak pernah 500 invalid input syntax),
 *   - sifat idempotensi dipertahankan persis: kunci natural sama → uuid sama
 *     → upsert/race-guard menimpa baris yang sama seperti sebelumnya.
 *
 * Pemakaian:
 *   deterministicEntityId("inv-mp-order", `${channel}:${orderNo}`)
 */

import { v5 as uuidv5 } from "uuid";

/** Namespace uuid v4 tetap NexiERP (dibuat sekali, tidak pernah berubah). */
const NEXIERP_KEY_NS = "8c4e5f2a-7b1d-4c9e-a6f3-2d8b5e1c9a74";

/**
 * Derive uuid v5 deterministik dari `kind` + kunci natural.
 * `kind` men-namespace jenis entitas (mis. "hr-attendance") supaya kunci
 * natural yang sama di jenis berbeda tidak pernah bertabrakan.
 */
export function deterministicEntityId(kind: string, key: string): string {
  return uuidv5(`${kind}:${key}`, NEXIERP_KEY_NS);
}
