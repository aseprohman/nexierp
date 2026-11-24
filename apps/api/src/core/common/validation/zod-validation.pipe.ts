import { type ZodType, type z } from "zod";
import { DomainError, type FieldIssue } from "../errors/domain.error";

/**
 * Bentuk struktural issue zod — supaya kompatibel baik dengan `zod` proyek
 * maupun `ZodError` internal `nestjs-zod` (@nest-zod/z) tanpa gesekan tipe.
 */
export interface ZodIssueLike {
  path: PropertyKey[];
  message: string;
}

export function zodIssueToFieldIssue(issue: ZodIssueLike): FieldIssue {
  return {
    field: issue.path.map(String).join(".") || "(root)",
    message: issue.message,
  };
}

/**
 * Parse + validasi payload dengan schema zod, untuk dipanggil manual di
 * controller:
 *
 *   const dto = await parseWith(loginSchema, req.body);
 *
 * Gagal validasi → `DomainError.validation` (400 `VAL-400`) berisi
 * field issues — otomatis tampil di problem+json `errors`.
 * Mendukung schema async (`.refine` async) lewat `safeParseAsync`.
 */
/**
 * Catatan tipe: hasil diketik `z.output<S>` (bukan `ZodType<Output>` dengan
 * satu parameter) — signature lama menyatukan Input=Output sehingga schema
 * ber-`.default()` (Input ≠ Output) menghasilkan tipe INPUT (field default
 * opsional) dan gagal assign ke `z.infer`. `result.data` memang selalu
 * output-side.
 */
export async function parseWith<S extends ZodType>(
  schema: S,
  value: unknown,
): Promise<z.output<S>> {
  const result = await schema.safeParseAsync(value);
  if (!result.success) {
    throw DomainError.validation(result.error.issues.map(zodIssueToFieldIssue));
  }
  return result.data;
}
