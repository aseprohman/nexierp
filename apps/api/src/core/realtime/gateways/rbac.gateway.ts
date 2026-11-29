/**
 * Gateway realtime Socket.IO — AUTH SESI DI HANDSHAKE (deny-by-default),
 * paritas dengan JwtAuthGuard REST:
 *
 * - Kredensial: cookie httpOnly `nexgea_at` (browser mengirim otomatis bila
 *   klien memakai `withCredentials: true`) ATAU `Authorization: Bearer`.
 * - Verifikasi: `JwtAuthGuard.authenticate()` — signature JWT + validasi
 *   baris `core_sessions` (isValid/revoked/expiry/user aktif).
 * - Gagal auth → koneksi langsung diputus; sukses → join room `user:<id>`
 *   supaya event (mis. `rbac.changed` via RealtimeService) terkirim
 *   tertarget per user.
 */
import { Logger } from "@nestjs/common";
import { JwtAuthGuard } from "@/core/auth";
import type { KernelRequest } from "@/core/rbac";
import { WebSocketGateway, WebSocketServer } from "@nestjs/websockets";
import type { Server, Socket } from "socket.io";

import { RealtimeService, userRoom } from "@/core/realtime/services/realtime.service";

@WebSocketGateway({
  path: "/socket.io",
  serveClient: false,
})
export class RbacGateway {
  private readonly logger = new Logger(RbacGateway.name);

  @WebSocketServer()
  server: Server | null = null;

  constructor(
    private readonly auth: JwtAuthGuard,
    private readonly realtime: RealtimeService,
  ) {}

  afterInit(server: Server): void {
    this.realtime.setServer(server);
    this.logger.log("Realtime gateway siap (Socket.IO).");
  }

  async handleConnection(client: Socket): Promise<void> {
    // Handshake membawa header HTTP yang sama seperti request REST
    // (Cookie / Authorization) — diteruskan apa adanya ke authenticate().
    const user = await this.auth.authenticate({
      headers: client.handshake.headers,
    } as KernelRequest);
    if (!user) {
      this.logger.warn(`Koneksi realtime ditolak (unauthenticated) — ${client.id}`);
      client.disconnect(true);
      return;
    }
    client.data.user = { id: user.id, username: user.username };
    void client.join(userRoom(user.id));
    this.logger.debug(`Realtime connect — user:${user.id} (${client.id})`);
  }
}
