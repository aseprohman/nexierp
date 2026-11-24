/**
 * Modul auth — kernel keamanan.
 *
 * - JwtModule: secret default = access secret (refresh memakai secret
 *   sendiri lewat opsi per-panggilan `signAsync/verifyAsync`).
 * - ConfigModule (@nestjs/config) diimpor agar ConfigService tersedia bagi
 *   service/guard modul ini walau belum global (bootstrap integrator).
 * - RbacModule menyediakan PermissionCompilerService untuk sessionView.
 * - AuthRepository = satu-satunya pengguna schema Drizzle di area ini.
 */
import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { JwtModule } from "@nestjs/jwt";

import { RbacModule } from "@/core/rbac";

import { AuthController } from "@/core/auth/controllers/auth.controller";
import { AuthService } from "@/core/auth/services/auth.service";
import { AuthRepository } from "@/core/auth/repositories/auth.repository";
import { JwtAuthGuard } from "@/core/auth/guards/jwt-auth.guard";
import { TokenSweepJob } from "@/core/auth/jobs/token-sweep.job";
import { jwtAccessSecret } from "@/core/auth/shared/jwt-secrets";

@Module({
  imports: [
    ConfigModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: jwtAccessSecret(config),
      }),
    }),
    RbacModule,
  ],
  controllers: [AuthController],
  providers: [AuthService, AuthRepository, JwtAuthGuard, TokenSweepJob],
  // AuthRepository diekspor: JwtAuthGuard (dipakai guard semua modul via
  // @UseGuards) menginjeksi repo ini — guard diinstansiasi dalam konteks
  // modul konsumen, jadi repo harus terjangkau dari sana.
  exports: [AuthService, AuthRepository, JwtAuthGuard, JwtModule],
})
export class AuthModule {}
