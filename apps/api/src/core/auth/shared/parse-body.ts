/**
 * Helper parse body controller auth — dipindah verbatim dari akhir
 * auth.controller.ts (refactor kind-folder: definisi level-modul pindah ke
 * tempat sah; controller tinggal dekorator + parse + delegasi).
 *
 * Hidup di shared/ (bukan types/) karena melempar @nestjs/common.
 */
import { BadRequestException } from "@nestjs/common";
import type { z } from "zod";

/** Parse body dengan zod — 400 ber-body kernel sederhana. */
export function parseBody<T extends z.ZodTypeAny>(
  schema: T,
  body: unknown,
): z.infer<T> {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new BadRequestException({
      statusCode: 400,
      message: "Body tidak valid",
      issues: parsed.error.issues.map((i) => ({
        path: i.path.join("."),
        message: i.message,
      })),
    });
  }
  return parsed.data;
}
