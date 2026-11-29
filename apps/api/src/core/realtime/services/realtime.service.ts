/**
 * Jembatan emit realtime — server Socket.IO dipasang oleh gateway saat
 * `afterInit`. Semua pemicu lintas modul inject service ini (bukan objek
 * `Server` mentah) supaya event berpusat di satu titik dan aman ketika
 * gateway belum siap / tidak ada koneksi aktif (no-op, tidak pernah throw).
 */
import { Injectable, Logger } from "@nestjs/common";
import type { Server } from "socket.io";

/**
 * Event standar: permission/role/menu user berubah → klien memuat ulang
 * `/auth/me` via `refreshPermissions()`. Payload minimal; klien tidak boleh
 * memperlakukan payload sebagai sumber data.
 */
export const RBAC_CHANGED_EVENT = "rbac.changed" as const;

/** Payload `rbac.changed`. */
export interface RbacChangedPayload {
  /** Pemicu invalidasi (mis. mutasi permission/role/route/modul/override). */
  reason: "rbac";
}

/** Nama room per-user — koneksi ter-auth join room ini di handleConnection. */
export function userRoom(userId: number): string {
  return `user:${userId}`;
}

@Injectable()
export class RealtimeService {
  private readonly logger = new Logger(RealtimeService.name);
  private server: Server | null = null;

  /** Dipanggil gateway setelah WS server siap. */
  setServer(server: Server | null): void {
    this.server = server;
  }

  /** Emit ke room satu user — no-op bila server belum siap. */
  emitToUser(userId: number, event: string, payload?: unknown): void {
    if (!this.server) return;
    try {
      this.server.to(userRoom(userId)).emit(event, payload);
    } catch (error) {
      this.logger.warn(
        `Emit ${event} ke user:${userId} gagal — ${(error as Error).message}`,
      );
    }
  }

  /** Emit ke banyak user sekaligus (mis. compiler.invalidateAll). */
  emitToUsers(userIds: Iterable<number>, event: string, payload?: unknown): void {
    if (!this.server) return;
    for (const userId of userIds) this.emitToUser(userId, event, payload);
  }
}
