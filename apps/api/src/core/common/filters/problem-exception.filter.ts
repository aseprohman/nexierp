import { HttpException, type ArgumentsHost, Catch, type ExceptionFilter, Logger } from "@nestjs/common";
import { STATUS_CODES } from "node:http";
import { ZodValidationException } from "nestjs-zod";
import { DEFAULT_DETAIL_BY_STATUS, DomainError, type FieldIssue } from "../errors/domain.error";
import { zodIssueToFieldIssue } from "../validation/zod-validation.pipe";

/**
 * Tipe struktural minimal Fastify reply/request — `@nestjs/platform-fastify`
 * tidak re-export tipe `fastify`, dan paket `fastify` tidak resolvable
 * langsung dari apps/api (pnpm strict).
 */
interface HttpReply {
  sent: unknown;
  status(code: number): HttpReply;
  type(contentType: string): HttpReply;
  send(payload: unknown): unknown;
}

interface HttpRequest {
  url?: string;
  raw?: { url?: string };
}

/** Content-type persis sesuai RFC 7807. */
export const PROBLEM_CONTENT_TYPE = "application/problem+json";

/** Prefix URI `type` — klien memetakan kode error → dokumentasi. */
const PROBLEM_TYPE_URN = "urn:nexierp:problem";

/** Fallback kode error berdasarkan status (konvensi §6). */
export const STATUS_TO_CODE: Record<number, string> = {
  400: "VAL-400",
  401: "AUTH-401",
  403: "FORB-403",
  404: "NOTF-404",
  409: "CONF-409",
  422: "VAL-422",
  429: "RATE-429",
};

/** Kode untuk status ≥ 500 tanpa kode eksplisit. */
export const SYSTEM_ERROR_CODE = "SYS-000";

/** Detail generik untuk 5xx agar internal error tidak bocor ke klien. */
const INTERNAL_DETAIL = DEFAULT_DETAIL_BY_STATUS[500];

/** Kode error pg untuk unique-violation — satu-satunya kode pg yang dipetakan filter ini. */
const PG_UNIQUE_VIOLATION_CODE = "23505";

/** Detail generik 23505 — nama constraint/table tidak boleh bocor ke klien. */
const UNIQUE_VIOLATION_DETAIL = "Data dengan nilai unik yang sama sudah ada.";

/**
 * Cari kode pg `23505` pada error itu sendiri atau rantai `cause`-nya.
 *
 * `DatabaseError` dari `pg` membawa `code` langsung; drizzle-orm
 * (0.44, driver node-postgres) umumnya melempar error pg apa adanya,
 * tapi lapisan perantara bisa membungkusnya lewat `cause`.
 * Guard `seen` menghindari loop pada rantai `cause` melingkar.
 */
function isPgUniqueViolation(exception: unknown): boolean {
  let current = exception;
  const seen = new Set<unknown>();
  while (typeof current === "object" && current !== null && !seen.has(current)) {
    seen.add(current);
    if ((current as { code?: unknown }).code === PG_UNIQUE_VIOLATION_CODE) return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

/** Dokumen problem RFC 7807 + field ekstensi repo (`code`, `errors`). */
export interface ProblemDocument {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance: string;
  code: string;
  errors?: FieldIssue[];
}

interface ResolvedProblem {
  status: number;
  code: string;
  detail: string;
  errors?: FieldIssue[];
  log?: { message: string; stack?: string };
}

/** Reason phrase standar RFC 9110 (mis. "Forbidden", "Conflict"). */
function resolveTitle(status: number): string {
  return STATUS_CODES[status] ?? "Error";
}

/**
 * Global exception filter → respons RFC 7807 `application/problem+json`:
 * `{ type, title, status, detail, instance, code, errors? }`.
 *
 * `code` diambil dari (urut prioritas):
 *   1. `DomainError.code` (error bisnis modul, mis. `INV-001`),
 *   2. properti `code` pada response HttpException,
 *   3. properti `X-Error-Code` pada response HttpException,
 *   4. fallback per status (STATUS_TO_CODE) — `SYS-000` untuk 5xx.
 *
 * 5xx di-log via logger (message + stack); detail ke klien diganti generik.
 */
@Catch()
export class ProblemExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const reply = ctx.getResponse<HttpReply>();
    const request = ctx.getRequest<HttpRequest>();

    const problem = this.resolve(exception);

    if (problem.log) {
      this.logger.error(problem.log.message, problem.log.stack);
    }

    const body: ProblemDocument = {
      type: `${PROBLEM_TYPE_URN}:${problem.code}`,
      title: resolveTitle(problem.status),
      status: problem.status,
      detail: problem.detail,
      instance: request.url ?? request.raw?.url ?? "",
      code: problem.code,
      ...(problem.errors?.length ? { errors: problem.errors } : {}),
    };

    if (reply.sent) return;
    reply.status(problem.status).type(PROBLEM_CONTENT_TYPE).send(body);
  }

  private resolve(exception: unknown): ResolvedProblem {
    if (!(exception instanceof HttpException)) {
      const message = exception instanceof Error ? exception.message : String(exception);
      const stack = exception instanceof Error ? exception.stack : undefined;

      // Unique-violation pg (23505) — biasanya dua request konkuren lolos
      // pre-check duplikat yang sama → 409, bukan 500. Log tetap memuat
      // pesan internal (termasuk nama constraint) untuk diagnostik server.
      if (isPgUniqueViolation(exception)) {
        return {
          status: 409,
          code: STATUS_TO_CODE[409],
          detail: UNIQUE_VIOLATION_DETAIL,
          log: {
            message: `Unhandled exception (pg 23505 → 409): ${message}`,
            stack,
          },
        };
      }

      return {
        status: 500,
        code: SYSTEM_ERROR_CODE,
        detail: INTERNAL_DETAIL,
        log: {
          message: `Unhandled exception: ${message}`,
          stack,
        },
      };
    }

    const status = exception.getStatus();
    const response = exception.getResponse();
    const responseObj = typeof response === "object" && response !== null ? response : {};
    const res = responseObj as Record<string, unknown>;

    const code =
      (exception instanceof DomainError && exception.code) ||
      (typeof res.code === "string" && res.code) ||
      (typeof res["X-Error-Code"] === "string" && (res["X-Error-Code"] as string)) ||
      (status >= 500 ? SYSTEM_ERROR_CODE : STATUS_TO_CODE[status] ?? `ERR-${status}`);

    // Error bisnis: detailnya memang ditujukan untuk klien, termasuk 5xx.
    const detail =
      exception instanceof DomainError
        ? exception.message
        : status >= 500
          ? INTERNAL_DETAIL
          : (typeof response === "string" && response) ||
            (typeof res.message === "string" && res.message) ||
            exception.message ||
            DEFAULT_DETAIL_BY_STATUS[status] ||
            "Terjadi kesalahan.";

    const errors = this.extractErrors(exception, res);

    const problem: ResolvedProblem = { status, code, detail, errors };
    if (status >= 500) {
      problem.log = {
        message: `${status} ${code} — ${exception.message}`,
        stack: exception.stack,
      };
    }
    return problem;
  }

  /** Kumpulkan field issues: DomainError, ZodValidationException (nestjs-zod), atau response.errors. */
  private extractErrors(exception: HttpException, res: Record<string, unknown>): FieldIssue[] | undefined {
    if (exception instanceof DomainError) return exception.errors;

    if (exception instanceof ZodValidationException) {
      return exception.getZodError().issues.map(zodIssueToFieldIssue);
    }

    const raw = res.errors;
    if (!Array.isArray(raw) || raw.length === 0) return undefined;

    const issues: FieldIssue[] = [];
    for (const item of raw) {
      if (item === null || typeof item !== "object") continue;
      const entry = item as { field?: unknown; message?: unknown; path?: unknown };
      if (typeof entry.message === "string") {
        // Bentuk zod issue `{ path, message }` maupun langsung `{ field, message }`.
        const field =
          typeof entry.field === "string"
            ? entry.field
            : Array.isArray(entry.path)
              ? entry.path.map(String).join(".")
              : "(root)";
        issues.push({ field, message: entry.message });
      }
    }
    return issues.length ? issues : undefined;
  }
}
