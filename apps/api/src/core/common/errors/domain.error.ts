import { HttpException } from "@nestjs/common";

/** Satu isu validasi per field — bentuk seragam untuk problem+json `errors`. */
export interface FieldIssue {
  /** Nama field bersifat dotted-path, mis. `items.0.qty`. */
  field: string;
  message: string;
}

/** Title default (Indonesia) per status — dipakai bila detail tidak diberikan. */
export const DEFAULT_DETAIL_BY_STATUS: Record<number, string> = {
  400: "Permintaan tidak valid.",
  401: "Autentikasi diperlukan.",
  403: "Akses ditolak.",
  404: "Resource tidak ditemukan.",
  409: "Konflik dengan data/status saat ini.",
  422: "Data tidak dapat diproses.",
  500: "Terjadi kesalahan internal pada server.",
};

/**
 * Error bisnis berkode (konvensi §6: `INV-001`, `SYS-001`, dsb.).
 *
 * Melewatkan `code` + `status` + optional `errors` (field issues) ke
 * `ProblemExceptionFilter` yang menyusun respons RFC 7807
 * `application/problem+json`.
 *
 * Contoh:
 *   throw DomainError.conflict("PO sudah di-approve", "PUR-002");
 *   throw DomainError.validation([{ field: "qty", message: "harus > 0" }]);
 */
export class DomainError extends HttpException {
  /** Kode error modul, mis. `INV-001`, `VAL-400`. */
  public readonly code: string;
  /** Isu per field (opsional — validasi). */
  public readonly errors?: FieldIssue[];

  constructor(options: {
    code: string;
    status: number;
    detail?: string;
    errors?: FieldIssue[];
  }) {
    const { code, status, detail, errors } = options;
    super(
      {
        statusCode: status,
        code,
        message: detail ?? DEFAULT_DETAIL_BY_STATUS[status] ?? "Terjadi kesalahan.",
        ...(errors?.length ? { errors } : {}),
      },
      status,
    );
    this.code = code;
    this.errors = errors;
  }

  /** Bentuk umum: kode & status bebas. */
  static of(code: string, status: number, detail?: string, errors?: FieldIssue[]): DomainError {
    return new DomainError({ code, status, detail, errors });
  }

  /** Validasi gagal (field issues). */
  static validation(errors: FieldIssue[], detail = "Data tidak valid."): DomainError {
    return new DomainError({ code: "VAL-400", status: 400, detail, errors });
  }

  static badRequest(detail?: string, code = "VAL-400"): DomainError {
    return new DomainError({ code, status: 400, detail });
  }

  static unauthorized(detail?: string, code = "AUTH-401"): DomainError {
    return new DomainError({ code, status: 401, detail });
  }

  static forbidden(detail?: string, code = "FORB-403"): DomainError {
    return new DomainError({ code, status: 403, detail });
  }

  static notFound(detail?: string, code = "NOTF-404"): DomainError {
    return new DomainError({ code, status: 404, detail });
  }

  static conflict(detail?: string, code = "CONF-409"): DomainError {
    return new DomainError({ code, status: 409, detail });
  }

  static unprocessable(detail?: string, code = "VAL-422"): DomainError {
    return new DomainError({ code, status: 422, detail });
  }

  static internal(detail?: string, code = "SYS-001"): DomainError {
    return new DomainError({ code, status: 500, detail });
  }
}

/** Type guard untuk membedakan error bisnis berkode dari HttpException biasa. */
export function isDomainError(exception: unknown): exception is DomainError {
  return exception instanceof DomainError;
}
