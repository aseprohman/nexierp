/**
 * Guard portal ECOM — JWT OPSIONAL: member (JWT core valid) → `req.user`
 * terisi; tamu (tanpa/invalid token) → lanjut anonim (identitas dari header
 * `x-device-key` di `identitasPembeli`). Endpoint member-only tetap memakai
 * `@UseGuards(JwtAuthGuard)` standar.
 *
 * Pola: memakai ulang verifikasi `JwtAuthGuard.authenticate` (AuthModule
 * mengekspor guard + JwtModule + AuthRepository) — TIDAK ada duplikasi
 * verifikasi JWT/ sesi di modul ECOM.
 */
import { Injectable, type CanActivate, type ExecutionContext } from "@nestjs/common";

import { JwtAuthGuard } from "@/core/auth";
import type { KernelRequest } from "@/core/rbac";

@Injectable()
export class PortalAuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtAuthGuard) {}

  /** Selalu true — JWT sah dipasang ke `req.user`, sisanya anonim (tamu). */
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<KernelRequest>();
    const user = await this.jwt.authenticate(req);
    if (user) req.user = user;
    return true;
  }
}
