# AGENTS.md — NexiERP

Instruksi yang SELALU dimuat saat sesi berjalan di repo ini. Isi: disiplin
**generate kode frontend (apps/web)** dan **backend (apps/api)** — diturunkan
dari skill `reusable-coder` dan diframe untuk **mode create**: keputusan
penempatan & bentuk file diambil BENAR sejak awal perencanaan, bukan
dibenarkan lewat refactor belakangan.

## Prinsip terkunci

1. **Feature-local dulu** — komponen baru lahir di fiturnya sendiri. Jangan
   mulai dari lib global "barangkali berguna".
2. **Duplikasi dulu, abstraksi belakangan** — menaikkan kode ke lapisan lebih
   tinggi HANYA dengan bukti pemakai: ≥2 fitur dalam satu modul → L2 lib
   modul; ≥2 modul → L1 core / L0 packages.
3. **Import hanya turun lapisan** (L3→L2→L1→L0). Tanpa import menyamping
   antar modul (`modules/a` ↔ `modules/b` dilarang) — kebutuhan lintas modul
   lewat kontrak publik: packages (baca) atau endpoint/outbox (tulis).
4. **`.tsx` murni UI** — data fetching, mutation, dan lifecycle data TIDAK
   pernah ada di dalam file komponen.

## Piramida lapisan — di mana file baru diletakkan

| Lapisan | Lokasi | Taruh file baru di sini bila… |
|---|---|---|
| L0 packages | `packages/schemas`, `packages/config` | kode dipakai FE **dan** BE, atau lintas modul terbukti (skema zod, kosakata domain & event) |
| L1 core | BE `apps/api/src/core/*`; FE `apps/web/src/components/{ui,shared,layout}`, `apps/web/src/{lib,hooks,stores}` | primitif generik TANPA logika bisnis, dipakai banyak modul |
| L2 lib modul | BE `apps/api/src/modules/<m>/shared/`; FE `apps/web/src/modules/<m>/{api,hooks,errors,types,lib}/` (folder kind akar modul) | reusable yang menyentuh domain modul SENDIRI, dipakai ≥2 fitur di modul itu |
| L3 feature | FE `apps/web/src/modules/<m>/components/<fitur>/` (+ file kind fitur `<fitur>-*.{ts,tsx}` di folder kind akar modul) | default untuk semua komponen fitur baru |

- **R6** Lib generik: logika bisnis tetap di L3; masuk lib hanya via
  parameter/config — bukan `if modul === 'x'`.
- Ragu? Mulai dari L3. Naik lapisan itu keputusan berbasis bukti, bukan
  optimisme — ekstraksi belakangan ditangani skill `reusable-coder`.

## Scaffold fitur frontend (pola emas: `modules/inv/` — kind-folder)

Layout fitur FE terkunci (aturan lengkap: skill
`frontend-scaffold-implementator`). File kind berawalan nama fitur di
folder kind AKAR modul; hanya komponen yang ber-folder per fitur:

```
modules/<m>/
├── api.ts, hooks.ts            # barrel akar modul (lintas fitur):
│                               # util wire + query key granular (mis. invKeys)
├── nav.ts                      # navigasi — SATU file per modul (tidak per fitur)
├── api/<fitur>-api.ts          # SATU-SATUNYA jalur HTTP fitur — tanpa React
├── hooks/<fitur>-hooks.ts      # useQuery/useMutation + HOOK AKSI (wiring toast/error/invalidasi)
├── errors/<fitur>-errors.ts    # kode & helper error domain fitur
├── types/<fitur>-types.ts      # konstanta & fungsi non-UI (view/DTO tetap dari @nexierp/schemas)
└── components/<fitur>/         # UI murni ONLY — satu fungsi tampilan per file
    ├── <fitur>-page.tsx        # halaman list (orkestrator)
    ├── <fitur>-form.tsx        # form buat/ubah (dialog)
    ├── <fitur>-grid.tsx        # grid/tabel
    └── <fitur>-tab-panel.tsx   # panel tab (detail multi-tab)
```

Aturan keras:

- **Import absolut** — antar-file modul wajib `@/…`; relative `./`/`../`
  dilarang, termasuk sesama file satu folder.
- **Komponen hanya di `components/<fitur>/`** — dilarang folder komponen
  langsung di akar modul (bentuk lama `modules/<m>/<fitur>/` berisi
  komponen) atau komponen lepas tanpa sub-folder fitur.
- **Wiring lahir di hook aksi** — mutasi + toast + pemetaan error lahir
  di `hooks/<fitur>-hooks.ts`; tidak pernah ditulis inline di komponen
  lalu dipindah.

### Alur generate fitur/komponen baru (urutan disiplin)

1. **Cek file kind se-modul dulu** — butuhan sama dipakai/perluas dari
   file kind fitur lain; dilarang file kind paralel berisi logic sama
   (pemakai ≥2 fitur → nama domain bersama, mis. `api/transaksi-api.ts`).
2. **Tipe view/DTO dari `@nexierp/schemas`** (`z.infer`) — DILARANG mirror
   hand-made (guard G8/G10).
3. **`api/<fitur>-api.ts`** — fungsi fetch/mutation; util wire & query key
   dari akar modul, jangan bikin paralel sendiri.
4. **`hooks/<fitur>-hooks.ts`** — bungkus `useQuery`/`useMutation` + hook
   aksi; invalidasi granular via query key akar modul (`invKeys` dkk.).
5. **`components/<fitur>/*.tsx`** — UI murni: data & callback via **props**;
   memanggil aksi hook (`aksi.simpan(v)`), bukan `.mutate()` inline; tanpa
   fetch, tanpa `useForm`, tanpa raw query, tanpa toast bisnis.
6. **Rute `page.tsx` TIPIS** — import langsung
   `@/modules/<m>/components/<fitur>/<fitur>-page` (ekspor named) + render
   satu komponen.
7. **Entri nav** ke `modules/<m>/nav.ts`; **typecheck** app terkait sebelum
   selesai.

### Pemecahan per fungsi tampilan (anti file gemuk)

Satu file `.tsx` = SATU tanggung jawab tampilan: page, detail page, form,
dialog, grid/tabel, kartu KPI, tab, treeview, seksi, aksi — masing-masing
file sendiri dengan penamaan `<fitur>-<fungsi>.tsx` (kebab-case,
komponen PascalCase, mis. `ProdukPage`).

Saat membuat file `.tsx` baru, hentikan diri bila ia mulai memikul ≥2
fungsi tampilan — pecah sejak lahir, jangan tunggu gemuk. Halaman
multi-tab/besar (>300 baris) dipecah sub-komponen per tab/section sejak
lahir (`<fitur>-tab-izin.tsx`, …) di folder fitur yang sama; komponen
halaman tetap satu pintu, sub-komponen menerima data via props — bukan
query duplikat. Mutation/lifecycle yang muncul saat menulis komponen =
sinyal pindah ke hook aksi, bukan alasan inline.

### Batas lintas sisi

- Util tipe/validasi dipakai FE **dan** BE → `packages/schemas` (satu
  sumber; cek: `node scripts/guard-satu-sumber.mjs`).
- **Override skema per sisi** — varian yang hanya dibutuhkan satu sisi
  (form FE, filter internal BE) lahir di `types/` modul sisi itu sebagai
  TURUNAN eksplisit schema dasar (`.extend/.omit/.pick/.refine`) — dilarang
  mirror hand-made; override dipakai ≥2 sisi/fitur → naik ke
  `packages/schemas`.
- Dilarang `apps/web` mengimpor `apps/api` atau sebaliknya.
- Komponen modul lain tidak boleh diimpor langsung — lewat kontrak/endpoint.
- Setelah mengubah `src/app/**`: `node scripts/check-page-tipis.mjs`.
- Bentuk scaffold & isi komponen diperiksa guard skill
  `frontend-scaffold-implementator` (`periksa-struktur-fitur.mjs` +
  `periksa-logika-ui.mjs`) — wajib 0 MERAH.
- Bentuk scaffold & batas lapisan backend diperiksa guard skill
  `backend-scaffold-implementator` (`periksa-struktur-modul-api.mjs` +
  `periksa-batas-lapisan.mjs`) — wajib 0 MERAH pada modul yang dieksekusi
  (modul bentuk lama = baseline KUNING yang ditagih saat disentuh).

### Konvensi penamaan callback (opsi hook vs prop komponen)

**Opsi hook aksi** (diterima hook, hanya reaksi UI-murni — sisa wiring
tetap di hook): pakai nama standar, jangan mengarang varian —

- `onSelesai` — sukses selesai; boleh ber-args untuk reset/target
  (mis. `onSelesai(paramKey)`);
- `onVersiBentrok` — 409 versi bentrok (banner "muat ulang data");
- `onHapusDiblokir` — 409 hapus diblokir (refetch detail);
- `onSodDilanggar` — 403 SoD;
- nama semantic domain (`onProgramTidakAktif`, `onSesiAktifLain`) hanya
  bila memang bukan salah satu di atas.

**Prop antar-komponen** (page → dialog/tab): nama semantik bebas
(`onCreated`, `onSaved`, `onKonfirmasi`, `onDibuat`) — di dalamnya
meneruskan ke opsi hook standar. Dilarang callback `onSuccess`/`onError`
mentah menembus kontrak hook.

**Pemecahan file kind hooks gemuk**: `hooks/<fitur>-hooks.ts` = hook
DATA (query-only); hook aksi lahir di `hooks/<fitur>-aksi-hooks.ts`
(bila masih gemuk, pecah per sub-domain `hooks/<fitur>-<subdomain>-aksi-hooks.ts`);
barrel akar me-re-ekspor keduanya.

## Scaffold backend apps/api (pola kind-folder — boundary per KIND)

Layout modul NestJS terkunci (aturan lengkap, prosedur C/A/B, katalog
koreksi bug: skill `backend-scaffold-implementator`). File kind disimpan di
folder kind AKAR modul — boundary dipisah per KIND, bukan per fitur:

```
apps/api/src/modules/<m>/
├── <m>.module.ts               # wiring SATU file per modul (controllers + providers)
├── controllers/<fitur>.controller.ts   # HTTP murni: guard RBAC, parse zod, Swagger — tanpa logika
├── services/<fitur>.service.ts         # orkestrasi: UoW + audit + outbox + numbering — tanpa SQL
├── domain/<aturan>.ts, <m>.errors.ts   # aturan bisnis MURNI — tanpa Nest, tanpa Drizzle
├── repositories/<fitur>.repository.ts  # SATU-SATUNYA pengguna schema Drizzle; method terima Db | Tx
├── types/<fitur>-types.ts              # z.infer @nexierp/schemas + override zod lokal — tanpa Nest/Drizzle
├── shared/                             # util lintas-fitur se-modul (L2): MutationContext, wire
├── jobs/<fitur>-<nama>.job.ts          # worker/cron — delegasi ke service; tanpa query langsung
└── integration/
    ├── listeners/<sumber>-<event>.listener.ts   # konsumen event lintas modul (payload dari @nexierp/schemas) — idempoten
    └── adapters/<penyedia>.adapter.ts           # klien vendor eksternal — plain class tanpa state, tanpa DB
```

Aturan keras backend:

- **Arah import satu arah** — `controllers` → `services` → {`domain`,
  `repositories`}; `domain`/`types` hanya boleh `@nexierp/schemas`
  + `@/core/common` (DomainError); `repositories` tidak mengimpor lapisan
  atas; `jobs`/`listeners` delegasi ke `services`.
- **Repository satu-satunya pengguna** `core/database/schema` & operator
  `drizzle-orm` — query tidak pernah ada di service/controller/job/listener.
- **Domain murni** — invariant, kalkulasi, state machine sebagai fungsi
  murni (I/O jadi parameter); tanpa `@nestjs/*`, tanpa Drizzle, tanpa DI.
- **Skema satu sumber + override** — view/DTO dari `@nexierp/schemas`
  (`z.infer`); override sisi-only lahir di `types/` kedua sisi (FE
  `modules/<m>/types/`, BE sama) sebagai turunan `.extend/.omit/.pick/
  .refine` — dilarang mirror hand-made (`node scripts/guard-satu-sumber.mjs`).
- **Import absolut `@/…`** antar-file modul (relative lama ditagih saat
  modul disentuh); lintas modul dilarang langsung — kosakata & tipe event
  dari `@nexierp/schemas` (baca), pengiriman via endpoint/outbox (tulis);
  event keluar diterbitkan dari `services/` via OutboxService DI DALAM
  transaksi.
- **Job pola baku** — setTimeout dinamis dari `onModuleInit`, interval
  dibaca ULANG tiap siklus dari module-config (0 = mati), guard overlap,
  `onModuleDestroy` clear timer, CTX_SISTEM, idempoten, satu siklus = satu
  delegasi service. Satu job didaftar di SATU module saja.
- **Adapter pola baku** — plain class tanpa state (dibentuk registry
  modul), fakta vendor terkunci di komentar header, tanpa akses DB.
- **Sub-folder fitur di dalam folder kind SAH** untuk modul besar
  (`controllers/master/`, …); akar modul hanya `*.module.ts` / `index.ts`.
- **Guard** — dua pemeriksa skill wajib 0 MERAH pada modul yang dieksekusi:
  `node <skill-dir>/scripts/periksa-struktur-modul-api.mjs [--root apps/api/src/modules] [--dir <modul>] [--strict]`
  `node <skill-dir>/scripts/periksa-batas-lapisan.mjs [--root apps/api/src/modules] [--dir <modul>] [--strict]`

## Kapan memanggil skill (bukan menangani sendiri)

- Extract duplikasi terbukti / audit lib bersama / optimasi performa
  berukur → `reusable-coder`.
- Membuat fitur/komponen halaman baru, merapikan scaffold satu modul,
  kode non-UI (fetch/mutation/hooks/errors/types) di dalam `.tsx`, wiring
  bisnis inline di komponen, atau wiring rusak setelah refactor →
  `frontend-scaffold-implementator`.
- Membuat modul/fitur/job/integrasi baru di `apps/api`, merapikan scaffold
  modul backend, memecah service monolitik (query+invariant+orkestrasi
  bercampur), memindahkan pasangan controller+service bentuk lama ke folder
  kind, atau wiring backend pecah pasca-refactor (provider, transaksi,
  guard RBAC, route, job/listener) → `backend-scaffold-implementator`.
- File komponen gemuk yang sudah ada → `dekomposisi-file-gemuk`.
- Membuat/mengubah `page.tsx`/`layout`/rute → `page-tipis-enforcer`.

## Disiplin git — commit WAJIB, tanpa push

- **Setiap perubahan yang selesai (satu task/batch logis) WAJIB di-commit
  ke git lokal pada sesi yang sama — TANPA `git push`** (push hanya atas
  instruksi eksplisit pemilik; remote dikelola manusia).
- Satu batch = satu commit logis (disiplin `refactor-modul-audit`
  Fase 3); pesan commit Bahasa Indonesia menyebut modul/fitur + alasan.
- Sebelum commit: verifikasi minimal sesuai jenis perubahan (typecheck app
  terkait; guard skill bila menyentuh scaffold) — jangan commit merah.
- Cek `git status` sebelum staging — artefak sesi (`.rundev/`, tarball
  arsip hapus, file `/tmp`) tidak ikut commit.
