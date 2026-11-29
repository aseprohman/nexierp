/**
 * Adapter Socket.IO — CORS di-resolve RUNTIME, bukan waktu dekorasi.
 *
 * `loadEnv()` berjalan di bootstrap SETELAH seluruh modul ter-import
 * (dekorator gateway dievaluasi saat import), sehingga opsi `cors` di
 * decorator `@WebSocketGateway` belum bisa membaca `WEB_ORIGIN`. Adapter
 * ini menyuntikkan CORS saat `createIOServer` — allowlist origin yang sama
 * dengan CORS REST di main.ts + `credentials: true` agar cookie httpOnly
 * sesi terkirim pada handshake.
 */
import { IoAdapter } from "@nestjs/platform-socket.io";
import type { ServerOptions } from "socket.io";

/** Allowlist origin web — sumber sama dengan `enableCors` di main.ts. */
export function webSocketOrigins(): string[] {
  return (process.env.WEB_ORIGIN ?? "http://localhost:3000,http://localhost:3100")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export class RealtimeIoAdapter extends IoAdapter {
  override createIOServer(port: number, options?: ServerOptions): unknown {
    return super.createIOServer(port, {
      ...options,
      cors: { origin: webSocketOrigins(), credentials: true },
    });
  }
}
