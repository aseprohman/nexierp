import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  // ——— Guard satu sumber (G13) — modul CORE (system & authorization) ————
  // Mirror types.ts telah dihapus: tipe leaf = z.infer view `@nexierp/schemas`
  // (src/core). Rule menahan kebangkitan mirror; diverifikasi guard
  // scripts/guard-satu-sumber.mjs.
  {
    files: ["src/modules/core/**/*.{ts,tsx}"],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["./types", "../types", "./schemas", "../schemas"],
              message:
                "Schema & tipe domain CORE satu sumber di @nexierp/schemas (src/core) — mirror lokal telah dihapus (guard-satu-sumber G6/G7).",
            },
            {
              // Mirror skema/tipe domain CORE dilarang; file konfigurasi
              // non-UI scaffold `types/<fitur>-types.ts` (tipe bentuk form
              // z.infer, konstanta opsi — BUKAN mirror domain) dikecualikan
              // (scaffold frontend-scaffold-implementator).
              regex:
                "^@/modules/core/schemas(/|$)|^@/modules/core/types(/(?![^/]+-types$)|$)",
              message:
                "Schema & tipe domain CORE satu sumber di @nexierp/schemas (src/core) — mirror lokal telah dihapus (guard-satu-sumber G6/G7); pengecualian: types/<fitur>-types.ts (konfigurasi non-UI scaffold).",
            },
            {
              // Exact modul `zod` saja — `@hookform/resolvers/zod`
              // (zodResolver, konsumen schema) tetap sah.
              regex: "^zod$",
              allowTypeImports: true,
              message:
                "Definisi zod lokal dilarang di modul web — schema satu sumber di @nexierp/schemas (import type { z } untuk z.infer diizinkan).",
            },
          ],
        },
      ],
    },
  },
  // ——— Guard satu sumber (G13) — modul INVENTORY (inv) ———————————————————
  // Mirror types.ts/schemas.ts dilarang: schema & kosakata domain satu sumber
  // di `@nexierp/schemas` (packages/schemas/src/inv — tipe.ts, schemas.ts,
  // views.ts). Rule menahan kebangkitan mirror; diverifikasi
  // scripts/guard-satu-sumber.mjs (--modul inv).
  {
    files: ["src/modules/inv/**/*.{ts,tsx}"],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["./types", "../types", "./schemas", "../schemas"],
              message:
                "Schema & tipe domain INVENTORY satu sumber di @nexierp/schemas (src/inv) — mirror lokal dilarang (guard-satu-sumber G6/G7).",
            },
            {
              // Mirror skema/tipe domain INVENTORY dilarang; file konfigurasi
              // non-UI scaffold `types/<fitur>-types.ts` (fungsi murni &
              // konstanta — BUKAN mirror domain) dikecualikan (scaffold
              // frontend-scaffold-implementator).
              regex:
                "^@/modules/inv/schemas(/|$)|^@/modules/inv/types(/(?![^/]+-types$)|$)",
              message:
                "Schema & tipe domain INVENTORY satu sumber di @nexierp/schemas (src/inv) — mirror lokal dilarang (guard-satu-sumber G6/G7); pengecualian: types/<fitur>-types.ts (konfigurasi non-UI scaffold).",
            },
            {
              // Exact modul `zod` saja — `@hookform/resolvers/zod`
              // (zodResolver, konsumen schema) tetap sah; `import type { z }`
              // untuk z.input/z.infer juga sah.
              regex: "^zod$",
              allowTypeImports: true,
              message:
                "Definisi zod lokal dilarang di modul web — schema satu sumber di @nexierp/schemas (import type { z } untuk z.infer diizinkan).",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/modules/ai/**/*.{ts,tsx}"],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["./types", "../types", "./schemas", "../schemas"],
              message:
                "Schema & tipe domain AI satu sumber di @nexierp/schemas (src/ai) — mirror lokal dilarang (guard-satu-sumber G6/G7).",
            },
            {
              // Mirror skema/tipe domain AI dilarang; file konfigurasi
              // non-UI scaffold `types/<fitur>-types.ts` (fungsi murni —
              // BUKAN mirror domain) dikecualikan (scaffold
              // frontend-scaffold-implementator).
              regex:
                "^@/modules/ai/schemas(/|$)|^@/modules/ai/types(/(?![^/]+-types$)|$)",
              message:
                "Schema & tipe domain AI satu sumber di @nexierp/schemas (src/ai) — mirror lokal dilarang (guard-satu-sumber G6/G7); pengecualian: types/<fitur>-types.ts (konfigurasi non-UI scaffold).",
            },
            {
              // Exact modul `zod` saja — `@hookform/resolvers/zod`
              // (zodResolver, konsumen schema) tetap sah; `import type { z }`
              // untuk z.input/z.infer juga sah.
              regex: "^zod$",
              allowTypeImports: true,
              message:
                "Definisi zod lokal dilarang di modul web — schema satu sumber di @nexierp/schemas (import type { z } untuk z.infer diizinkan).",
            },
          ],
        },
      ],
    },
  },
  // Modul berikutnya: tambah blok G13 serupa saat modulnya dimigrasi &
  // didaftarkan di packages/schemas/satu-sumber.json.
]);

export default eslintConfig;
