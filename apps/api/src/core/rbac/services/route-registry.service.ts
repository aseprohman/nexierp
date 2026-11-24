/**
 * Registry route — memori cache tabel `core_routes` (method, uri_pattern,
 * permission_code) untuk guard RBAC v2 route-centric.
 *
 * Konsep (docs/audit-backend-core-rbac-v2.md D2):
 *  - `core_routes` adalah inventory SEMUA endpoint API — diisi
 *    `podman/backend/scanroutes.sh` dari metadata router NestJS;
 *  - `resolve(method, path)` memetakan request → permission_code
 *    `{modul}.{fitur}.{method}` bila endpoint terdaftar, `null` bila tidak
 *    (deny-by-default di guard);
 *  - matching per-segmen: segmen pattern berawalan `:` (mis. `:id`)
 *    menerima segmen apa pun non-kosong; trailing slash diabaikan;
 *  - load lazy saat resolve pertama; `invalidate()` memaksa reload dari DB;
 *  - kegagalan load DB → registry kosong (FAIL-CLOSED: semua resolve null)
 *    + log error, dan load di-retry pada resolve berikutnya.
 */
import { Injectable, Logger } from "@nestjs/common";

import { RouteRegistryRepository } from "@/core/rbac/repositories/route-registry.repository";

/** Satu entri route hasil parse `core_routes`. */
export interface RouteRegistryEntry {
  method: string;
  uriPattern: string;
  permissionCode: string;
  /** Segmen `uri_pattern` — elemen berawalan ":" adalah parameter. */
  segments: string[];
}

@Injectable()
export class RouteRegistryService {
  private readonly logger = new Logger(RouteRegistryService.name);

  /** Entri route per method lowercase — fail-closed: kosong = deny semua. */
  private entries = new Map<string, RouteRegistryEntry[]>();

  /** Sudah berhasil load dari DB (registry siap pakai). */
  private loaded = false;

  /** Promise load berjalan — mencegah double-load paralel. */
  private loading: Promise<void> | null = null;

  constructor(private readonly routeRegistryRepo: RouteRegistryRepository) {}

  /**
   * Muat seluruh `core_routes` ke memori — mengganti isi registry lama.
   * Concurrency-safe: panggilan paralel berbagi satu query.
   */
  async load(): Promise<void> {
    if (this.loading) return this.loading;
    this.loading = this.doLoad()
      .then(() => {
        this.loaded = true;
      })
      .finally(() => {
        this.loading = null;
      });
    return this.loading;
  }

  /** Paksa reload dari DB (dipanggil setelah CRUD `core_routes`). */
  async invalidate(): Promise<void> {
    this.loaded = false;
    await this.load();
  }

  /**
   * Resolusi request → permission_code. `null` = endpoint TIDAK terdaftar
   * (guard wajib menolak — deny-by-default).
   *
   * @param method verb HTTP (case-insensitive)
   * @param path   path TANPA prefix global `/api` dan tanpa query string
   *               (mis. `/system/users/123`); trailing slash diabaikan.
   */
  async resolve(method: string, path: string): Promise<string | null> {
    const entry = await this.resolveEntry(method, path);
    return entry?.permissionCode ?? null;
  }

  /**
   * Resolusi request → ENTRI route utuh (method, uri_pattern,
   * permission_code) — dipakai guard (code) dan admin IAM (resolve
   * method+path → id baris core_routes, mis. override per-user per rute).
   * `null` = endpoint TIDAK terdaftar (deny-by-default).
   */
  async resolveEntry(method: string, path: string): Promise<RouteRegistryEntry | null> {
    if (!this.loaded) {
      // Lazy load pertama (dan retry bila load sebelumnya gagal — DB belum
      // siap saat onModuleInit). Gagal lagi → registry tetap kosong.
      try {
        await this.load();
      } catch {
        return null;
      }
    }
    const normalizedMethod = method.toLowerCase();
    const pathSegments = splitSegments(path);
    for (const entry of this.entries.get(normalizedMethod) ?? []) {
      if (matchSegments(entry.segments, pathSegments)) {
        return entry;
      }
    }
    return null;
  }

  /** Jumlah route ter-load per method (observabilitas/test). */
  size(): number {
    let total = 0;
    for (const list of this.entries.values()) total += list.length;
    return total;
  }

  /* ------------------------------------------------------------------ */
  /* Internal                                                            */
  /* ------------------------------------------------------------------ */

  /** Query DB → isi map. Gagal = registry kosong + log (fail-closed). */
  private async doLoad(): Promise<void> {
    try {
      const rows = await this.routeRegistryRepo.findAllRoutes();

      const next = new Map<string, RouteRegistryEntry[]>();
      for (const row of rows) {
        const method = row.method.toLowerCase();
        const entry: RouteRegistryEntry = {
          method,
          uriPattern: row.uriPattern,
          permissionCode: row.permissionCode,
          segments: splitSegments(row.uriPattern),
        };
        const list = next.get(method);
        if (list) list.push(entry);
        else next.set(method, [entry]);
      }
      // Deterministik: route dengan LEBIH SEDIKIT segmen param dicoba lebih
      // dulu — pattern literal menang atas `:param` bila keduanya cocok.
      for (const list of next.values()) {
        list.sort(
          (a, b) =>
            a.segments.filter((s) => s.startsWith(":")).length
            - b.segments.filter((s) => s.startsWith(":")).length,
        );
      }
      this.entries = next;
    } catch (error) {
      // FAIL-CLOSED: registry kosong → setiap resolve null → guard menolak.
      this.entries = new Map();
      this.loaded = false;
      this.logger.error(
        `RouteRegistry gagal memuat core_routes — registry KOSONG (deny-by-default). ${(error as Error).message}`,
      );
      throw error;
    }
  }
}

/** Pecah path/pattern jadi segmen non-kosong — leading & trailing slash hilang. */
function splitSegments(pathOrPattern: string): string[] {
  return pathOrPattern.split("/").filter((segment) => segment.length > 0);
}

/** Cocokkan segmen pattern vs segmen path — `:param` menerima segmen apa pun non-kosong. */
function matchSegments(pattern: string[], path: string[]): boolean {
  if (pattern.length !== path.length) return false;
  for (let i = 0; i < pattern.length; i++) {
    const p = pattern[i]!;
    if (p.startsWith(":")) continue; // param — sudah dijamin non-kosong oleh splitSegments
    if (p !== path[i]) return false;
  }
  return true;
}
