import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  // Guard satu sumber (G13) — schema & tipe domain ECOM satu sumber di
  // @nexierp/schemas (src/ecom); portal hanya `import type` + schema input
  // bernilai untuk validasi form (pemakai schema, bukan pendefinisi).
  {
    files: ["src/modules/**/*.{ts,tsx}"],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["./types", "../types", "./schemas", "../schemas"],
              message:
                "Schema & tipe domain satu sumber di @nexierp/schemas (src/ecom) — mirror lokal dilarang (guard-satu-sumber G6/G7).",
            },
          ],
        },
      ],
    },
  },
]);

export default eslintConfig;
