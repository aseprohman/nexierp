/** Konfigurasi Jest untuk apps/api (ts-jest, environment node). */
const config = {
  preset: "ts-jest",
  testEnvironment: "node",
  // `.spec.ts` (konvensi repo) ATAU `.e2e-spec.ts` (spec integrasi) —
  // helper `*-test-app.ts`/`*-shim.ts` tidak ikut dijalankan sebagai test.
  testRegex: ".*(\\.|e2e-)spec\\.ts$",
  moduleFileExtensions: ["js", "json", "ts"],
  // Semua spec = integrasi DB yang berbagi satu database test — worker
  // paralel akan membalap (mutasi matrix/role lintas spec) → serialkan.
  maxWorkers: 1,
  // Resolusi alias path tsconfig (`@/*` → `src/*`) & workspace package
  // TS-source (@nexierp/schemas) saat runtime jest — tanpa perlu build dist.
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/src/$1",
    // Sub-path modul SEBELUM entri umum `@nexierp/schemas`
    // (urutan mapper penting — entri pertama yang menang).
    "^@nexierp/schemas/core$": "<rootDir>/../../packages/schemas/src/core/index.ts",
    "^@nexierp/schemas$": "<rootDir>/../../packages/schemas/src/index.ts",
  },
};

export default config;
