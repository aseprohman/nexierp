"use client";

/**
 * Klien realtime (Socket.IO) — penerima event server, sumber penggerak
 * `refreshPermissions()` auth-store.
 *
 * - Sesi: cookie httpOnly `nexierp_at` dikirim otomatis browser pada
 *   handshake (`withCredentials: true`) — TANPA token di localStorage,
 *   paritas dengan api-client.
 * - Handshake gagal/tertolak (belum login / sesi mati) → backend memutus;
 *   klien TIDAK reconnect sendiri — koneksi dikelola app-shell berdasar
 *   state `user` (login → connect, logout → disconnect).
 * - Event `rbac.changed` (permission/role/menu berubah di server) →
 *   `refreshPermissions()` memuat ulang `/auth/me` — komponen yang membaca
 *   `can()`/`permissions` otomatis ikut ke-render ulang (zustand).
 */
import { io, type Socket } from "socket.io-client";

import { API_URL } from "@/lib/api-client";
import { useAuthStore } from "@/stores/auth-store";

let socket: Socket | null = null;

/** Hubungkan sesi aktif ke realtime gateway (idempoten — satu koneksi saja). */
export function connectRealtime(): void {
  if (socket) return;
  socket = io(API_URL, {
    withCredentials: true,
    transports: ["polling", "websocket"],
    reconnectionDelayMax: 15_000,
  });
  socket.on("rbac.changed", () => {
    void useAuthStore.getState().refreshPermissions();
  });
}

/** Putus koneksi realtime (logout / sesi berakhir) dan buang listener. */
export function disconnectRealtime(): void {
  socket?.disconnect();
  socket = null;
}
