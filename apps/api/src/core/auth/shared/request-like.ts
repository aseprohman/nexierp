/**
 * Tipe request struktural (Fastify) untuk kernel auth — sengaja tidak
 * mengimpor tipe `fastify` langsung (bukan dependency langsung apps/api).
 */
import type { AuthenticatedUser } from "@/core/rbac";

export interface RequestLike {
  headers: Record<string, string | string[] | undefined>;
  ip?: string;
  user?: AuthenticatedUser;
}

/** IP asli request (fallback "-" agar NOT NULL kolom terpenuhi). */
export function ipOf(req: RequestLike): string {
  return (typeof req.ip === "string" && req.ip) || "-";
}

/** User-Agent asli request (fallback "unknown" seperti mockup). */
export function userAgentOf(req: RequestLike): string {
  const ua = req.headers["user-agent"];
  if (typeof ua === "string" && ua) return ua;
  if (Array.isArray(ua) && ua[0]) return ua[0];
  return "unknown";
}
