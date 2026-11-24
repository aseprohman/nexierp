/**
 * Helper dokumentasi OpenAPI dari skema zod — sumber kebenaran kontrak tetap
 * zod (`@nexierp/schemas` / skema lokal controller); dokumentasi Swagger hanya
 * "proyeksinya" via `zodToOpenAPI` (nestjs-zod, sudah terpasang).
 *
 * Pola pemakaian di controller:
 *
 *   @Post("login")
 *   @ApiZodBody(loginBodySchema)
 *   @ApiZodOk({ data: tokenPairSchema, description: "Login sukses." })
 *   @ApiProblem400()
 *   @ApiProblem401("Kredensial salah.")
 *   async login(...) { ... }
 *
 * Konvensi bentuk respons (§6 arsitektur):
 * - Sukses      → `{ data, meta? }`; `meta` = metadata pagination `buildPage`.
 * - Error       → problem+json RFC 7807 (`ProblemExceptionFilter`):
 *                 `{ type, title, status, detail, instance, code, errors? }`.
 */
import { applyDecorators } from "@nestjs/common";
import {
  ApiBody,
  ApiParam,
  ApiQuery,
  ApiResponse,
} from "@nestjs/swagger";
import type { SchemaObject } from "@nestjs/swagger/dist/interfaces/open-api-spec.interface";
import { zodToOpenAPI } from "nestjs-zod";
import type { z } from "zod";

import { pageMetaSchema } from "@nexierp/schemas";

import { PROBLEM_CONTENT_TYPE, STATUS_TO_CODE } from "../filters/problem-exception.filter";

export { zodToOpenAPI };

/* ------------------------------------------------------------------ */
/* Envelope sukses `{ data, meta? }`                                   */
/* ------------------------------------------------------------------ */

export interface ApiZodOkOptions {
  /** Skema zod untuk field `data`. */
  data?: z.ZodTypeAny;
  /** Sertakan `meta` pagination (hasil `buildPage` — konvensi §6). */
  meta?: boolean;
  /** Keterangan respons (default "Sukses"). */
  description?: string;
  /** Status HTTP sukses — 200 default, 201 untuk create. */
  status?: 200 | 201 | 202;
}

/** Dokumentasikan respons sukses ber-envelope `{ data, meta? }`. */
export function ApiZodOk(options: ApiZodOkOptions) {
  const { data, meta = false, description = "Sukses", status = 200 } = options;
  const properties: Record<string, SchemaObject> = {};
  const required: string[] = [];
  if (data) {
    properties["data"] = zodToOpenAPI(data);
    required.push("data");
  }
  if (meta) {
    properties["meta"] = zodToOpenAPI(pageMetaSchema);
    required.push("meta");
  }
  return ApiResponse({
    status,
    description,
    schema: { type: "object", properties, required },
  });
}

/* ------------------------------------------------------------------ */
/* Body & parameter path                                               */
/* ------------------------------------------------------------------ */

/** Dokumentasikan body request dari skema zod. */
export function ApiZodBody(schema: z.ZodTypeAny, description?: string) {
  return ApiBody({ description, schema: zodToOpenAPI(schema) });
}

/** Param path `:id` numerik positif — kontrak `parseIdParam`. */
export function ApiIdParam(
  name = "id",
  description = "Id numerik baris (PK) — harus bilangan bulat >= 1.",
) {
  return ApiParam({ name, description, schema: { type: "integer", minimum: 1 } });
}

/* ------------------------------------------------------------------ */
/* Query params                                                        */
/* ------------------------------------------------------------------ */

/** Query string opsional. */
export function ApiQueryString(name: string, description?: string) {
  return ApiQuery({ name, required: false, description, schema: { type: "string" } });
}

/** Query integer opsional dengan batas opsional. */
export function ApiQueryInt(
  name: string,
  description?: string,
  opts: { minimum?: number; maximum?: number; default?: number } = {},
) {
  return ApiQuery({
    name,
    required: false,
    description,
    schema: { type: "integer", ...opts },
  });
}

/**
 * Filter flat `filter[key]=value` — konvensi §6 (`PageRequest.fromQuery`).
 * Nilai list dikirim berulang (`filter[a]=1&filter[a]=2` → IN "1,2").
 */
export function ApiFilterQuery(key: string, description?: string) {
  return ApiQueryString(
    `filter[${key}]`,
    description ?? `Filter baris: nilai kolom \`${key}\`.`,
  );
}

/** Pagination standar `page`/`limit`/`sort` (konvensi §6). */
export function ApiPageQueries() {
  return applyDecorators(
    ApiQueryInt("page", "Nomor halaman (mulai 1).", { minimum: 1, default: 1 }),
    ApiQueryInt("limit", "Ukuran halaman (maks 200).", { minimum: 1, maximum: 200, default: 20 }),
    ApiQueryString("sort", "Urutan: `field` (ASC) atau `-field` (DESC), mis. `-created_at`."),
  );
}

/**
 * Ledakkan field zod object menjadi query params — skema tiap field
 * (enum/regex/default) ikut terdokumentasi. `omit` untuk field yang bukan
 * query (mis. `page`/`limit` sudah di-cover `ApiPageQueries`).
 */
export function ApiZodQueryFields<T extends z.ZodRawShape>(
  schema: z.ZodObject<T>,
  omit: readonly (keyof T & string)[] = [],
) {
  const decorators = Object.entries(schema.shape)
    .filter(([name]) => !omit.includes(name as keyof T & string))
    .map(([name, field]) =>
      ApiQuery({
        name,
        required: false,
        schema: zodToOpenAPI(field as z.ZodTypeAny) as SchemaObject,
      }),
    );
  return applyDecorators(...decorators);
}

/* ------------------------------------------------------------------ */
/* Error problem+json (RFC 7807)                                       */
/* ------------------------------------------------------------------ */

/** Skema `application/problem+json` kernel (`ProblemExceptionFilter`). */
export const problemSchema: SchemaObject = {
  type: "object",
  properties: {
    type: { type: "string", example: "urn:nexierp:problem:VAL-400" },
    title: { type: "string", example: "Bad Request" },
    status: { type: "integer", example: 400 },
    detail: { type: "string", example: "Body tidak valid" },
    instance: { type: "string", example: "/api/system/users" },
    /** Kode error repo — mis. VAL-400, AUTH-401, FORB-403, NOTF-404, CONF-409. */
    code: { type: "string", example: "VAL-400" },
    errors: {
      type: "array",
      description: "Field issues (validasi) — bila ada.",
      items: {
        type: "object",
        properties: {
          field: { type: "string", example: "username" },
          message: { type: "string", example: "Username minimal 3 karakter" },
        },
        required: ["field", "message"],
      },
    },
  },
  required: ["type", "title", "status", "detail", "instance", "code"],
};

/** Respons error problem+json generik — content-type persis RFC 7807,
 * contoh `code`/`status`/`type` spesifik per status HTTP. */
export function ApiProblem(status: number, description: string) {
  const code = STATUS_TO_CODE[status] ?? `ERR-${status}`;
  const problemProps = problemSchema.properties as Record<string, SchemaObject>;
  return ApiResponse({
    status,
    description,
    content: {
      [PROBLEM_CONTENT_TYPE]: {
        schema: {
          ...problemSchema,
          properties: {
            ...problemProps,
            type: { ...problemProps["type"], example: `urn:nexierp:problem:${code}` },
            status: { ...problemProps["status"], example: status },
            code: { ...problemProps["code"], example: code },
          },
        },
      },
    },
  });
}

export const ApiProblem400 = (
  description = "Payload/query tidak valid — rincian field di `errors` (VAL-400).",
) => ApiProblem(400, description);

export const ApiProblem401 = (
  description = "Tidak terautentikasi — sesi/token tidak valid (AUTH-401).",
) => ApiProblem(401, description);

export const ApiProblem403 = (
  description = "Permission route tidak dipegang user (FORB-403).",
) => ApiProblem(403, description);

export const ApiProblem404 = (
  description = "Data tidak ditemukan (NOTF-404).",
) => ApiProblem(404, description);

export const ApiProblem409 = (
  description = "Konflik — data dipakai/duplikat (CONF-409/SYS-409).",
) => ApiProblem(409, description);

/** Error baku endpoint terlindungi sesi + route-centric guard: 401 + 403. */
export function ApiAuthProblems() {
  return applyDecorators(ApiProblem401(), ApiProblem403());
}

/* ------------------------------------------------------------------ */
/* Respons non-JSON (mis. ekspor CSV)                                  */
/* ------------------------------------------------------------------ */

/** Respons unduhan file (mis. CSV) — konten mentah + content-type khusus. */
export function ApiFileResponse(contentType: string, description: string) {
  return ApiResponse({
    status: 200,
    description,
    content: { [contentType]: { schema: { type: "string", format: "binary" } } },
  });
}
