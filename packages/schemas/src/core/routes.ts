// Route registry CORE — registry SEMUA endpoint API (core_routes) & method HTTP.
// Konsep v2 route-centric: setiap endpoint dipetakan ke satu permission code
// "{modul}.{fitur}.{method}" (denormalisasi di core_routes.permission_code,
// kanonik di core_permissions.code — keputusan §C1 audit RBAC v2).

import { z } from "zod";
import { isoDateTimeSchema } from "./common";

/** core_http_method — method HTTP lowercase (enum DDL v2). */
export const httpMethodSchema = z.enum([
  "get",
  "post",
  "patch",
  "put",
  "delete",
]);
export type HttpMethod = z.infer<typeof httpMethodSchema>;

/**
 * uri_pattern — path API TANPA prefix `/api`, per-segmen, dukung segmen `:param`
 * (konvensi §C8). Query string dinormalisasi di luar pattern.
 */
export const uriPatternSchema = z
  .string()
  .min(1, "URI pattern wajib diisi")
  .max(255, "URI pattern maksimal 255 karakter (varchar(255))")
  .regex(/^\//, "URI pattern harus diawali '/', mis. /v1/system/roles/:id")
  .regex(/^[^\s?]*$/, "URI pattern tanpa spasi & tanpa query string");

/** Baris core_routes — business key (method, uri_pattern) unik. */
export const routeSchema = z.object({
  id: z.number().int().positive(),
  method: httpMethodSchema,
  uriPattern: uriPatternSchema,
  /** Kode permission "{modul}.{fitur}.{method}" (varchar(96), denormalisasi). */
  permissionCode: z.string().min(1, "Permission code wajib diisi").max(96),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema.nullable(),
});
export type Route = z.infer<typeof routeSchema>;

/** Request daftarkan route baru (POST /v1/system/routes — util synchronizeRoutes). */
export const createRouteSchema = z.object({
  method: httpMethodSchema,
  uriPattern: uriPatternSchema,
  permissionCode: z.string().min(1, "Permission code wajib diisi").max(96),
});
export type CreateRouteInput = z.infer<typeof createRouteSchema>;

/** View route untuk kontrak API daftar/detail — kini identik baris core_routes. */
export const routeViewSchema = routeSchema;
export type RouteView = z.infer<typeof routeViewSchema>;
