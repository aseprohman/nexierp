/**
 * Param decorator `@CurrentUser()` — baca `req.user` yang dipasang
 * JwtAuthGuard. Nilai `undefined` bila route publik (tanpa guard).
 */
import { createParamDecorator, type ExecutionContext } from "@nestjs/common";

import type { AuthenticatedUser } from "@/core/rbac/types/rbac-types";

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser | undefined =>
    ctx.switchToHttp().getRequest().user,
);
