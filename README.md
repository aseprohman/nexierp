# NexiERP

Production-grade, multi-module ERP built as a **pnpm + Turborepo monorepo**: a NestJS/Fastify API
on PostgreSQL with Drizzle ORM, a Next.js admin console, and a public e-commerce portal.
The system covers the full back office of a trading/business group — accounting, inventory,
procurement, sales, POS, e-commerce, F&B, HR, payments, shipping, WhatsApp, workflow and AI —
with a shared RBAC/IAM kernel and a strict, guard-enforced layering discipline.

| | |
|---|---|
| Backend | ~231k LOC TypeScript across 1,006 files, 14 domain modules |
| Admin frontend | ~177k LOC TypeScript/TSX across 1,564 files, 14 feature modules |
| E-commerce portal | ~10k LOC (Next.js RSC-first storefront) |
| Database | PostgreSQL 17 (+ TimescaleDB, pg_cron), 85 numbered DDL patches |
| Deployment | Podman rootless + Quadlet systemd units behind nginx |

> **About this repository** — the source code published here is a **curated excerpt only**:
> it exists to give a short overview of the codebase structure, the libraries used, and the
> architectural patterns. It is **not** the full production system — the figures above (LOC,
> module count, DDL patches) describe the complete internal system, while this repo keeps a
> representative subset of modules with sample features. The documentation below describes
> the full-system architecture for context.

---

## System architecture

```
                                ┌──────────────────────────────┐
                                │            nginx             │
                                │  TLS · vhost routing · WS    │
                                └──────┬───────┬───────┬───────┘
                       /               │ /api  │ /socket.io/   /nexierp/
                       │               │       │               │
              ┌────────▼───────┐ ┌─────▼─────┐ │    ┌──────────▼─────────┐
              │  web  (Next.js)│ │ api :3001 │ │    │  MinIO (S3 API)    │
              │  admin console │ │  NestJS + │◄┘    │  media & documents │
              │  port 3000     │ │  Fastify  │      └──────────┬─────────┘
              └────────┬───────┘ └────┬──────┘                 │
                       │              │                        │
              ┌────────▼───────┐      │       ┌────────────────▼────────┐
              │ ecom portal    │      │       │ PostgreSQL 17           │
              │ (Next.js :3200)│      │       │ + TimescaleDB + pg_cron │
              └────────┬───────┘      │       │ schema per module       │
                       │              │       └────────────────┬────────┘
                       └───────┐      │                        │
                               │      ▼                        │
                               │  ┌──────────┐   REST/webhook  │
                               │  │  Redis   │   ┌─────────────▼──────────────┐
                               │  │ cache/   │   │ Third-party vendors        │
                               │  │ lock/    │   │ Midtrans · DOKU · Biteship │
                               │  └──────────┘   │ Evolution API (WhatsApp)   │
                               │                 │ LLM (Anthropic/OpenAI)     │
                               ▼                 └────────────────────────────┘
                    ┌──────────────────┐
                    │ internal network │   All containers publish no ports;
                    │    cema-net      │   only nginx is exposed.
                    └──────────────────┘
```

**One backend, three consumers.** A single NestJS API serves the admin console (React Query
over REST), the public storefront (server-rendered portal), and vendor webhooks (raw-body
signature verification). Everything shares one PostgreSQL database with per-module schemas,
one Redis, and one MinIO object store.

---

## Technology stack

| Layer | Technology | Version |
|---|---|---|
| Runtime | Node.js / TypeScript (strict) | — |
| Monorepo | pnpm workspaces + Turborepo | — |
| API framework | NestJS on **Fastify** (global prefix `api`) | 11 |
| ORM | Drizzle ORM + drizzle-kit (schema-first) | 0.44 |
| Database | PostgreSQL + TimescaleDB + pg_cron | 17 |
| Cache / locks / queues | Redis via ioredis (BullMQ, Redlock) | 5 |
| Realtime | Socket.IO gateway (session-authenticated handshake) | 4.8 |
| Auth | Custom JWT (no Passport), argon2 password hashing, server-side sessions | — |
| Validation | Zod — one source of truth in `@nexierp/schemas` | 3.25 |
| API docs | Swagger / OpenAPI (`@nestjs/swagger`) | 11 |
| Scheduling | `@nestjs/schedule` + config-driven setInterval-style jobs | 6 |
| Rate limiting | `@nestjs/throttler` | 6 |
| HTTP server tuning | 16 MB body limit, rawBody retained for webhook signatures | — |
| Logging | pino structured logging | — |
| Object storage | MinIO (S3-compatible) via `@aws-sdk/client-s3` + presigned URLs | 3 |
| Mail | SMTP via nodemailer, delivery logged to `core_mail_log` | 10 |
| Admin frontend | Next.js App Router + React | 16 / 19 |
| Styling / UI | Tailwind CSS v4, Radix UI (shadcn-style `components/ui`), lucide, sonner | — |
| Data & forms | React Query 5, zustand 5, react-hook-form 7 | — |
| Charts / calendar / maps | Tremor, Recharts, react-big-calendar, `@vis.gl/react-google-maps` | — |
| Portal | Next.js RSC-first, zustand, no client-side query cache | — |
| Container runtime | Podman rootless + Quadlet (systemd user units) | — |
| Reverse proxy | nginx (TLS, WS upgrade, static MinIO bucket-path) | — |
| Testing | Jest + ts-jest (serialized integration specs on a shared test DB) | — |

---

## Repository layout

```
nexierp/
├── apps/
│   ├── api/                     # @nexierp/api — NestJS + Fastify (port 3001)
│   │   └── src/
│   │       ├── core/            # kernel: 11 subsystems (see below)
│   │       │   ├── auth/        # JWT + server-side sessions
│   │       │   ├── rbac/        # route-centric RBAC v2
│   │       │   ├── database/    # Drizzle pool, UnitOfWork, schema/, seeds
│   │       │   ├── outbox/      # transactional outbox
│   │       │   ├── audit/       # append-only audit trail
│   │       │   ├── realtime/    # Socket.IO gateway + adapter
│   │       │   ├── storage/     # MinIO/S3, media library, presigned URLs
│   │       │   ├── mailer/      # SMTP, mail log
│   │       │   ├── numbering/   # document numbering
│   │       │   ├── config/      # zod-validated env + per-module configs
│   │       │   └── common/      # errors, filters, pagination, pk-cipher,
│   │       │                    #   deterministic UUIDs, swagger, throttling
│   │       └── modules/         # 14 domain modules (uniform anatomy)
│   ├── web/                     # admin console — Next.js App Router (port 3000)
│   │   └── src/
│   │       ├── app/             # thin routes: (app) + (auth) groups per module
│   │       ├── modules/         # feature modules mirroring the API modules
│   │       ├── components/      # ui (shadcn-style) · layout · shared · auth
│   │       ├── lib/             # api-client, realtime, media, pagination, ui-guard
│   │       ├── stores/          # zustand (auth, ui)
│   │       └── hooks/
│   └── portal/
│       └── ecommerce/           # public storefront + member area (port 3200)
├── packages/
│   ├── schemas/                 # @nexierp/schemas — zod contracts, subpath per module
│   └── config/                  # @nexierp/config — shared tsconfig presets
├── ddl/                         # 85 numbered SQL patches (01-core.sql … 89-*.sql)
├── podman/                      # local dev stacks: postgres, redis, minio, mailpit,
│   │                            #   evolution-api(+db), api, web, worker Containers
│   ├── scanroutes.sh            # syncs all endpoints into core_routes (RBAC)
│   └── *.sql                    # ~60 idempotent seed SQL (menus, RBAC, masters)
├── deploy/                      # production deployment (Podman Quadlet + nginx)
│   ├── systemd/                 # 8 quadlet .container units (cema-net)
│   ├── env/                     # @X@-tokenized env templates; secrets generated on host
│   ├── nginx/                   # vhost templates (admin + storefront)
│   └── lib/deploy.sh            # deployment engine (artifacts-only strategy)
├── docs/                        # ~85 design/analysis/audit documents (see below)
├── rundev.sh                    # dev orchestrator (infra in Podman, apps on host)
├── deploy.sh                    # production deploy wrapper: infra|db|api|web|ecom|vhost|all
└── turbo.json                   # build / typecheck / lint / test pipeline
```

---

## Domain modules

Every module lives in `apps/api/src/modules/<m>/` with the same anatomy, and has a mirrored
feature module in `apps/web/src/modules/<m>/`:

```
modules/<m>/
├── <m>.module.ts                        # single wiring point (controllers + providers)
├── controllers/<fitur>.controller.ts    # HTTP only: RBAC guards, zod parsing, Swagger
├── services/<fitur>.service.ts          # orchestration: UoW + audit + outbox + numbering
├── domain/<rules>.ts                    # pure business rules — no Nest, no Drizzle
├── repositories/<fitur>.repository.ts   # ONLY place Drizzle is touched; receives Db | Tx
├── types/<fitur>-types.ts               # z.infer from @nexierp/schemas + local overrides
├── shared/                              # module-wide utilities (L2 lib)
├── jobs/<fitur>-<name>.job.ts           # cron/worker — delegates to services
└── integration/
    ├── listeners/…                      # cross-module event consumers (idempotent)
    └── adapters/…                       # third-party vendor clients (stateless)
```

| Module | Domain | Highlights |
|---|---|---|
| `core` | IAM, RBAC, menus, master data, regions, module configs | route registry (`core_routes`), permission compiler, audit trail, numbering |
| `acc` | Accounting | journals, GL, accounting invariants validated as pure functions |
| `fin` | Finance | cash/bank management |
| `inv` | Inventory | AVCO/FIFO valuation as pure domain math, stock balance rebuild, available-to-promise (ATP) facade |
| `purchasing` | Procurement | PO lifecycle, supplier management |
| `sls` | Sales | quotation → sales order state machine |
| `pos` | Point of Sale | outlet operations |
| `ecom` | E-commerce backend | server-side cart/checkout recompute, order state machine, storefront APIs |
| `fnb` | Food & Beverage | restaurant/production flows |
| `shipment` | Shipping | Biteship integration, waybills, tracking |
| `pgw` | Payment gateway | Midtrans + DOKU channels, vendor configs (AES-encrypted), webhook logs with dedupe, reconciliation |
| `hr` | Human resources | employee lifecycle |
| `wa` | WhatsApp | Evolution API integration, chatbot mode (LLM-backed) |
| `wf` | Workflow engine | approval chains, E2E-tested flows |
| `ai` | AI / LLM | provider registry (api_keys AES-256-GCM at rest), usage ledger & budgets, multi-vendor adapter without vendor SDKs |
| `ast` | Assets | designed (DDL + docs); NestJS module pending |
| `rsv` | Reservations | designed (DDL + docs); NestJS module pending |

---

## Backend architecture

### Layered request path

```
HTTP → controller (guard RBAC · parse zod · Swagger)
     → service    (UnitOfWork: business txn + audit + outbox + numbering)
     → domain     (pure functions: invariants, calculations, state machines)
     → repository (only Drizzle user; methods take Db | Tx)
```

Import direction is strictly one-way: `controllers → services → {domain, repositories}`.
`domain/` and `types/` depend only on `@nexierp/schemas` and common kernel errors. Jobs and
listeners never query — they delegate to services. This is enforced by two guard scripts
(`periksa-struktur-modul-api.mjs`, `periksa-batas-lapisan.mjs`) which must report zero
violations on touched modules.

### Core kernel (11 subsystems)

| Subsystem | Responsibility |
|---|---|
| `database` | global `pg.Pool` → Drizzle; `UnitOfWork` wraps exactly one business transaction; 18 per-module schema files mirror `ddl/` |
| `auth` | JWT verification + per-request server-side session validation (`core_sessions`); httpOnly cookie **or** Bearer; refresh tokens + sweep job |
| `rbac` | route-centric RBAC v2: permissions `{module}.{feature}.{method}` matched against `core_routes`; deny-by-default |
| `outbox` | transactional outbox: events enqueued inside the business transaction; relay polls with `FOR UPDATE SKIP LOCKED` |
| `audit` | append-only `core_audit_trail`, actor from JWT, written in the same transaction as the change |
| `realtime` | Socket.IO gateway; session parity with REST guards at handshake; per-user rooms; runtime-configurable CORS via custom IO adapter |
| `storage` | MinIO S3 client, media library, browser presigned URLs under a bucket-path prefix |
| `mailer` | nodemailer SMTP; every send logged to `core_mail_log` |
| `numbering` | gap-safe document numbering (invoices, orders, journals) |
| `config` | zod-validated env schema + per-module business configuration |
| `common` | typed domain error catalog, exception filters, pagination, throttling, Swagger setup, deterministic UUIDs, **pk-cipher** |

---

## Frontend architecture

**Admin console (`apps/web`).** Next.js App Router with route groups `(app)`/`(auth)`.
Every `page.tsx` is thin — it imports and renders one feature component. All feature logic
lives in the module tree with a locked scaffold:

```
modules/<m>/
├── api.ts, hooks.ts              # module barrels: wire utils + granular query keys
├── nav.ts                        # navigation — one file per module
├── api/<fitur>-api.ts            # the ONLY HTTP path of a feature (no React inside)
├── hooks/<fitur>-hooks.ts        # useQuery/useMutation + action hooks (toast/error/invalidate)
├── errors/<fitur>-errors.ts      # domain error codes & helpers
├── types/<fitur>-types.ts        # constants + z.infer views from @nexierp/schemas
└── components/<fitur>/           # pure UI only — one display function per file
    ├── <fitur>-page.tsx          # list page (orchestrator)
    ├── <fitur>-form.tsx          # create/edit dialog
    ├── <fitur>-grid.tsx          # table
    └── <fitur>-tab-panel.tsx     # multi-tab detail panels
```

Components receive data and callbacks via props; they call action hooks
(`aksi.simpan(value)`), never inline `.mutate()`, fetching, toasts, or form state libraries.
A guard script (`check-page-tipis.mjs`) keeps route files thin; two more guards enforce the
scaffold shape and forbid UI logic in `.tsx`.

**Storefront (`apps/portal/ecommerce`).** Next.js RSC-first: server-rendered catalog and
checkout flows, minimal client state (zustand), no client query cache — reads go through
storefront APIs that recompute everything server-side.

---

## Shared contracts — `@nexierp/schemas`

All DTOs and view types are `z.infer` of zod schemas in `packages/schemas`, exported as
subpath imports per module (`@nexierp/schemas/inv`, `…/acc`, …). Frontend and backend import
the same definitions; hand-made type mirrors are banned and checked by
`scripts/guard-satu-sumber.mjs`. Side-specific variants (form defaults, internal filters)
must be explicit `.extend/.omit/.pick/.refine` derivatives of the base schema.

---

## Key design decisions and their benefits

| Decision | Benefit |
|---|---|
| **Single-source zod contracts** (`@nexierp/schemas`) | FE/BE type drift is impossible by construction; validation logic exists once; a schema change breaks compilation on both sides at once |
| **Route-centric RBAC, deny-by-default** (`core_routes`) | An endpoint that isn't registered returns 403 — new routes are protected *before* anyone remembers to protect them; `podman/scanroutes.sh` syncs the registry automatically; no security hole from a forgotten decorator |
| **JWT + server-side sessions** | Stateless signature check per request, but instant revocation via `core_sessions` (expiry/status checked in DB per request); no Passport dependency to fight; refresh + sweep job cleans stale tokens |
| **Transactional outbox** (`FOR UPDATE SKIP LOCKED`) | Cross-module/vendor events are written atomically with the business change — no lost events on crash, no dual-write inconsistency; relay is at-least-once and consumers are idempotent |
| **Layer pyramid L0→L3, imports only downward** | Feature code stays local until reuse is *proven* (≥2 consumers), preventing premature abstractions; guards make violations red in CI, not in review |
| **No sideways imports between modules** | Cross-module reads go through Symbol-token in-process facades (e.g. `INV_ATP_SERVICE` consumed by `ecom`); writes go through outbox topics — modules can be developed, tested, and deleted independently |
| **Pure `domain/` layer** | Valuation math (AVCO/FIFO), state machines, and accounting invariants run in unit tests with no DB, no Nest, no DI — the hardest logic has the cheapest tests |
| **Repository as the only Drizzle user** (`Db | Tx`) | SQL is reviewable in one place; services compose the same methods inside or outside a transaction; query tuning has a single address |
| **UnitOfWork per business transaction** | Audit + outbox + numbering + aggregates commit or roll back together — no half-written documents |
| **Audit trail in the same transaction** | Actor comes from the JWT (never client payload) and cannot diverge from the data change; complete who-did-what without eventual-consistency gaps |
| **Optimistic locking via If-Match/ETag** | Concurrent edits of the same document fail loudly instead of silently overwriting; CORS exposes the ETag header specifically to support this |
| **pk-cipher (AES-256-GCM)** | Autoincrement primary keys are never exposed to the browser — IDs are opaque, enumerated resources are not guessable |
| **Vendor credentials encrypted at rest** | Payment-gateway and LLM api_keys are AES-256-GCM in the DB, write-only through the API — a DB dump alone doesn't leak vendor accounts |
| **Server-side recompute for cart/checkout** | Prices, discounts, shipping fees are never trusted from the client; the portal cart is only an intent, the server rebuilds the truth |
| **Config-driven module parameters & jobs** | Feature switches live in `core_module_configs` (e.g. ATP mode, fallback shipping fee), job intervals are re-read every cycle (0 = off) — behavior changes without redeploy; jobs are overlap-guarded and idempotent |
| **Error catalog with typed domain codes** | Modules raise `DomainError` with cataloged codes; FE maps codes to messages/toasts once, so UX handling stays consistent |
| **Drizzle schema-first, SQL-patch DDL** | `ddl/NN-*.sql` patches are reviewable, ordered history; `drizzle-kit` generates from the TS mirrors that the code actually imports — schema and code can't drift silently |
| **Serialized integration tests** (`maxWorkers: 1`) | Specs share one real PostgreSQL test DB — tests exercise real transaction/locking behavior instead of mocks, deterministically |
| **Webhook rawBody + signature verification** | Payment/marketplace webhooks are verified against the exact bytes received; 16 MB limit + webhook log dedupe table blocks replay/duplicates |

---

## Data layer

- **PostgreSQL 17** with TimescaleDB and pg_cron (deploy image `pgdb17`).
- **Schema ownership:** each module owns its tables (`core_*`, `inv_*`, `acc_*`, `pos_*`,
  `fnb_*`, `purchasing_*`, `sls_*`, `ecom_*`, `hr_*`, `pgw_*`, `shp_*`, `wa_*`, `wf_*`,
  `ai_*`, …).
- **Two representations, one source of flow:** `ddl/` holds 85 ordered SQL patches (the
  migration history applied to environments); `apps/api/src/core/database/schema/*.ts` holds
  the Drizzle mirrors the code compiles against. Design precedes code — every module has an
  `arsitektur-database-<domain>.md` gate document in `docs/` before DDL is written.
- **Cross-domain reads are deliberate:** a few read-only joins span module schemas
  (e.g. `sls_pesanan_penjualan` read by shipment, `hr_karyawan` read by payroll flows) —
  writes never cross modules directly, only through outbox events.
- **Redis** is used for cache, BullMQ queues, and Redlock distributed locks.
- **MinIO** stores media/documents; browsers receive presigned URLs under a bucket-path
  prefix proxied by nginx (`/nexierp/<key>`).

---

## Third-party integrations

| Vendor | Module | Pattern |
|---|---|---|
| Midtrans, DOKU | `pgw` | payment channels, environment-aware vendor configs, webhook receiver with signature check + log dedupe, reconciliation |
| Biteship | `shipment` | stateless adapter class, waybill/tracking jobs |
| Evolution API (self-hosted WhatsApp) | `wa` | dedicated `evolution-db` + `evolution-api` containers, chatbot mode backed by LLM |
| Anthropic / OpenAI-compatible LLMs | `ai` | HTTP adapters **without vendor SDKs**, encrypted api_keys, usage ledger with monthly budgets |

All vendor access goes through `modules/<m>/integration/adapters/` — plain, stateless
classes with vendor facts locked in header comments and no DB access.

---

## Local development

`rundev.sh` is the dev orchestrator:

- **Infra runs in Podman** (from `podman/<stack>/run.sh`): PostgreSQL (dev container
  `nexierp-postgres` on `127.0.0.1:15433`), Redis, MinIO, Mailpit (catch-all SMTP UI),
  Evolution API + its DB.
- **Apps run on the host** with pidfiles under `.rundev/`: web `:3000`, api `:3001`,
  portal `:3200`. The script fails fast if `DATABASE_URL` points at the wrong port.
- Commands: `./rundev.sh start|stop|restart|status|build|logs`.

```bash
pnpm install
cp apps/api/.env.example apps/api/.env      # fill in your values
pnpm --filter api drizzle-kit generate      # schema: apps/api/src/core/database/schema
pnpm dev                                    # Turborepo task pipeline
pnpm --filter api test                      # Jest (integration, serialized)
```

Required env (see `apps/api/.env.example`): `DATABASE_URL`, `REDIS_URL`,
`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `PK_CIPHER_SECRET`, `MINIO_*`, `WEB_ORIGIN`,
`WA_*`, `MAIL_*`, `ECOM_PORTAL_URL`.

Idempotent seed SQL (menus, RBAC grants, regional/master data) lives in `podman/*.sql`;
per-module seed scripts (`pnpm --filter api seed:inv` etc.) produce realistic test data.

---

## Production deployment

`deploy.sh` wraps `deploy/lib/deploy.sh` with stacks: `infra | db | api | web | ecom | vhost | all | status`.

- **Podman rootless + Quadlet**: 8 systemd user units — `nexierp-db`, `nexierp-api`,
  `nexierp-web`, `nexierp-ecom`, `nexierp-redis`, `nexierp-minio`, `nexierp-evolution-db`,
  `nexierp-evolution-api` — all on an internal `cema-net` network, **no published ports**;
  only nginx reaches them.
- **nginx** terminates TLS and routes by vhost: `/` → web, `/api` → api:3001,
  `/socket.io/` → api (WebSocket upgrade headers), `/nexierp/` → MinIO bucket path.
- **Artifacts-only deploy**: built bundles are shipped, plain source is never rsynced;
  env files are `@X@`-tokenized templates with secrets generated on the target host.
- **DB deploy** is a snapshot strategy: dev-dump → `pg_restore`.
- Non-secret deployment config lives in `deploy/deploy.env`; see `deploy/README.md` for the
  full runbook.

---

## Testing

Jest + ts-jest across `apps/api` (~40 spec files, `*.spec.ts` / `*.e2e-spec.ts`):

- Integration specs run serialized (`maxWorkers: 1`) against a **real PostgreSQL test DB** —
  transactions, locking (`FOR UPDATE`), and outbox behavior are tested for real, not mocked.
- Path aliases (`@/`, `@nexierp/schemas`) are mapped to TypeScript sources so tests exercise
  the code as written.
- The `core` module ships a `testing/` harness shared by module specs.
- Architecture guards double as tests: scaffold/layering scripts must exit with zero
  violations on touched modules.

---

## Documentation map (`docs/`, ~85 documents)

| Document group | Purpose |
|---|---|
| `peta-modul.md` | module map + shared contracts — the source of truth all analyses derive from |
| `arsitektur-database-<domain>.md` | design gate per domain; must exist before DDL is written |
| `analisa-modul-<domain>[-vN].md` | feature analysis per module (many iterated to v2–v4) |
| `audit-*.md` | implementation audits, incl. comparisons against Odoo (`inv`, `purchasing`) |
| `laporan-modul-*.md`, `MIGRASI-BACKEND.md` | per-module verification and backend migration status |

Coding discipline for contributors (layer pyramid, scaffold rules, git commit hygiene) is
specified in [AGENTS.md](AGENTS.md) and enforced by the guard scripts referenced there.
