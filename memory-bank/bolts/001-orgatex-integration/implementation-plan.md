---
stage: plan
bolt: 001-orgatex-integration
created: 2026-11-05T06:39:49Z
---

## Implementation Plan: orgatex-integration (bolt 001)

### Objective

1. Stand up the **runnable project skeleton** that every later bolt builds on (the platform foundation, decided at Checkpoint 3).
2. Deliver the **read side of the Dummy OrgaTEX API**:
   - the `orgatex` database schema;
   - the single JSON training-scenario seed;
   - the **`ORGATEX_GATEWAY`** port, with a `DummyOrgatexAdapter` that calls the dummy over HTTP (SC-1).

**No UI features** are built in this bolt. The client is only an empty, working Vite shell. The station screens start in bolt 008.

### Stories in scope

- **001-serve-batches-and-recipes** (Must): requirements DB-1 (read), DB-2, IR-07 / NFR-14, A-01. It is the data source for FR-1, FR-2, FR-3 and FR-5.

---

### 1. What will change?

Today the repository holds documents only. After this bolt:

1. **One command starts the app locally**:
   - `docker compose up -d` runs PostgreSQL 16;
   - `npm run dev` runs NestJS on :3000 and Vite on :5173, with `/api` proxied to NestJS;
   - `npm run build && npm start` runs NestJS serving both `/api` and the built UI on one port.
2. **One command checks quality:** `npm run check` runs Prettier check, ESLint (type-aware), the TypeScript type check, Jest (server) and Vitest (client).
3. **The Dummy OrgaTEX read contract is live:**
   - `GET /api/batches`
   - `GET /api/batches/:batchId`
   - `GET /api/batches/:batchId/recipe`

   It is backed by the `orgatex` schema and seeded from one JSON file.
4. **WeighingMS can read OrgaTEX through `ORGATEX_GATEWAY` only.** The binding is `DummyOrgatexAdapter`, which makes HTTP calls to a configurable `ORGATEX_BASE_URL` (default: the same server).
5. **Shared server foundations:**
   - `DomainError` with stable codes;
   - a global exception filter returning `{ error: { code, message, details } }`;
   - a global `ValidationPipe` (whitelist + forbidNonWhitelisted);
   - NestJS Logger;
   - typed config from `.env`;
   - Swagger at `/api/docs`.

### 2. Which files will be created or modified?

**Repository root (new):**

| File | Purpose |
|---|---|
| `package.json` | npm workspaces `server`, `client`; scripts `dev`, `build`, `start`, `check`, `test`, `lint`, `format`, `typecheck`, `db:up`, `db:migrate`, `db:seed`, `db:reset` |
| `tsconfig.base.json` | `strict: true` and shared compiler options |
| `eslint.config.mjs` | Flat config: typescript-eslint recommended-type-checked, `no-explicit-any`, `no-floating-promises`, `no-console`; react-hooks for the client |
| `.prettierrc`, `.prettierignore` | 2 spaces, single quotes, semicolons, trailing commas, width 100 |
| `docker-compose.yml` | `postgres:16` service `weighingms-postgres`. **Host port 5433** avoids clashing with a locally installed PostgreSQL. Named volume. |
| `docker/postgres/init/01-create-test-db.sql` | Creates the `weighingms_test` database next to `weighingms` |
| `.env.example` | `DATABASE_URL`, `DATABASE_URL_TEST`, `PORT=3000`, `ORGATEX_BASE_URL=http://localhost:3000/api`, `STATION_ID=STN-01`. **Training-only local credentials.** `.env` is git-ignored. |
| `.gitignore` | `node_modules`, `dist`, `.env`, coverage, Playwright output |
| `README.md` | Prerequisites (Node 24, Docker), the run, test and seed commands |

**`server/` (NestJS):**

```text
server/
├── package.json, tsconfig.json, tsconfig.build.json, nest-cli.json, jest.config.ts
├── prisma/
│   ├── schema.prisma               # multiSchema: ["orgatex", "weighingms"]; orgatex models only in this bolt
│   ├── migrations/…                # first migration (committed)
│   ├── seed/training-scenario.json # THE single scenario source (→ evidence STEP-17-dummy-data.json)
│   └── seed.ts                     # loads the JSON into the orgatex schema (idempotent: clear + insert)
├── src/
│   ├── main.ts                     # /api prefix, ValidationPipe, exception filter, Swagger, serve client/dist
│   ├── app.module.ts
│   ├── shared/
│   │   ├── errors/domain-error.ts            # DomainError(code, message, details) + code → HTTP status table
│   │   ├── errors/http-exception.filter.ts   # → { error: { code, message, details } }
│   │   ├── config/app-config.ts              # typed, validated env (@nestjs/config)
│   │   └── prisma/prisma.service.ts, prisma.module.ts
│   └── modules/
│       ├── dummy-orgatex/                    # TRAINING SUBSTITUTE: owns the orgatex schema
│       │   ├── dummy-orgatex.module.ts
│       │   ├── dummy-orgatex.controller.ts   # GET /batches, /batches/:batchId, /batches/:batchId/recipe
│       │   ├── application/dummy-orgatex.service.ts
│       │   ├── infrastructure/orgatex.repository.ts   # the ONLY code touching orgatex tables
│       │   └── dto/batch.dto.ts, recipe.dto.ts         # Swagger-documented response shapes
│       └── orgatex-gateway/                  # WeighingMS side of the boundary (B2)
│           ├── orgatex.gateway.ts            # interface OrgatexGateway + ORGATEX_GATEWAY token + types
│           ├── dummy-orgatex.adapter.ts      # HTTP (global fetch) → ORGATEX_BASE_URL; error mapping
│           └── orgatex-gateway.module.ts     # binds ORGATEX_GATEWAY → DummyOrgatexAdapter
└── test/
    ├── global-setup.ts             # migrate reset + seed weighingms_test
    ├── dummy-orgatex.api.spec.ts   # Supertest
    ├── orgatex-gateway.api.spec.ts # adapter → real dummy over loopback HTTP
    └── architecture.spec.ts        # boundary rules (see Testing)
```

Unit tests are co-located (`*.spec.ts`): the domain-error filter, the adapter with mocked `fetch`, the service mapping, and the seed loader.

**`client/` (React + Vite), skeleton only:**

`package.json`, `vite.config.ts` (dev proxy `/api` → :3000; Vitest jsdom), `tsconfig.json`, `index.html`, `src/main.tsx`, `src/App.tsx` (a neutral "WeighingMS station — UI arrives in bolt 008" placeholder with **no scenario data**), `src/api/` (empty typed-client folder, a reserved convention), `src/App.test.tsx` (smoke).

**`memory-bank/` (modified):** this bolt's `implementation-plan.md`, then `implementation-walkthrough.md` and `test-walkthrough.md` in later stages; `bolt.md` and the construction log.

### 3. Which requirements and stories are being implemented?

| Item | How it is covered |
|---|---|
| **Story 001-serve-batches-and-recipes**, AC1 | `GET /api/batches` → `{ items }` with the 4 seeded batches |
| AC2 | `GET /api/batches/B-24187` header |
| AC3 | `GET /api/batches/B-24187/recipe` → 5 components, seq 1–5, integer mg |
| AC4 | `404 BATCH_NOT_FOUND` with the standard error body |
| AC5 | Remove a batch from the seed JSON → it disappears (test with a fixture copy) |
| AC6 | `ORGATEX_GATEWAY` → `DummyOrgatexAdapter` over HTTP, never the schema |
| **DB-1** (read part) | The three read endpoints. The consumption POST, status changes and faults come in bolt 002. |
| **DB-2** | The single JSON seed, loaded by `npm run db:seed` and reloaded for tests. The training *reset* endpoint comes in bolt 002. |
| **IR-07 / NFR-14** | Gateway interface + DI token; swapping in a real adapter changes only the provider binding |
| **NFR-6** | All quantities are `Int` milligrams in the DB and API (`targetMg`, `toleranceMg`, `fabricWeightMg`), with `uom` for display |
| Standards | tech-stack, data-stack (schemas, Prisma, mg, UTC, business IDs), coding-standards (layout, naming, errors, logging), api-conventions (`/api`, `{ items }`, camelCase, status codes, Swagger) |

**Seed content (from the prototype + D-04 / D-11):**

| Batch | Order | Machine | Fabric | Shade | Comp. | Status |
|---|---|---|---|---|---|---|
| B-24187 | SO-9931 | JET-04 | 100% CTN knit · 480 kg | Teal 4C | 5 | **RELEASED** |
| B-24188 | SO-9931 | JET-07 | 100% CTN knit · 520 kg | Teal 4C | 5 | **RELEASED** |
| B-24190 | SO-9944 | JET-02 | CVC fleece · 310 kg | Navy 12 | 7 | QUEUED |
| B-24191 | SO-9947 | WINCH-01 | Viscose jersey · 190 kg | Rose 08 | 4 | QUEUED |

- The B-24187 recipe is the approved scenario table. It includes Blue RSPL = **DYE-1180** (D-11), the colours from the prototype, the lots, and integer mg.
- Statuses follow **D-04** (the prototype shows B-24187 as WEIGHING and B-24188 as QUEUED, which is only a snapshot of a session in progress).
- B-24188 reuses the Teal 4C recipe.
- **Training-only filler:** the 7-component (B-24190) and 4-component (B-24191) recipes are plausible placeholder data, marked as such in the JSON (`"note": "training filler"`). No acceptance test depends on their values.
- Containers, scales and operators are **not** seeded here. They belong to WeighingMS (003/004) and the device dummies (002); they will be added to the same JSON file in those bolts.

### 4. Which APIs are involved?

**Provided (Dummy OrgaTEX, WB-16 training contract; no claim about the real OrgaTEX, A-01):**

| Method | Path | Success | Errors |
|---|---|---|---|
| GET | `/api/batches?stationId=STN-01` (default STN-01) | `200 { items: Batch[] }` | — |
| GET | `/api/batches/:batchId` | `200 Batch` | `404 BATCH_NOT_FOUND` |
| GET | `/api/batches/:batchId/recipe` | `200 { batchId, shade, items: RecipeComponent[] }` | `404 BATCH_NOT_FOUND` |

- `Batch` = `{ batchId, orderNo, machine, fabric, fabricWeightMg, shade, componentCount, status, stationId, releasedAt | null }`
- `RecipeComponent` = `{ seq, dyestuffCode, name, colour, targetMg, toleranceMg, uom: 'g' | 'kg', lotNo }`

**Consumed (WeighingMS side):** `OrgatexGateway.listBatches(stationId)`, `getBatch(batchId)`, `getRecipe(batchId)` are implemented by `DummyOrgatexAdapter`, which calls the three endpoints above over HTTP. Error mapping:
- HTTP 404 → `BATCH_NOT_FOUND`;
- network error, timeout (default 2 s) or 5xx → `ORGATEX_UNAVAILABLE` (503), logged at error level with the URL and status (IR-09).

**Also provided:** `/api/docs` (Swagger UI) and `/api/docs-json`, the contract evidence.

### 5. How will this be tested?

| Level | Tests |
|---|---|
| **Unit (Jest)** | `HttpExceptionFilter`: DomainError → status + body; class-validator error → `400 VALIDATION_FAILED`; unknown → `500` without leaking internals. `DummyOrgatexAdapter` with mocked `fetch`: 200 mapping, 404 → `BATCH_NOT_FOUND`, 500 / network / timeout → `ORGATEX_UNAVAILABLE`. Service: empty recipe → `{ items: [] }`. |
| **API integration (Jest + Supertest, `weighingms_test`)** | Each endpoint: status codes and payloads equal the seed file (e.g. seq 3 = DYE-4471 · 94000 · 500 · g · 2026-0387); `b-24187` → 404; error body shape. |
| **Seed (AC5)** | Load a fixture copy with B-24191 removed → `GET /api/batches` returns 3 items. |
| **Gateway over HTTP (AC6, SC-1)** | Boot the Nest app on a random port; the gateway reads B-24187 through the real HTTP contract. |
| **Architecture (boundary B2/B7)** | A scan of `server/src`: only `modules/dummy-orgatex/infrastructure` may use the orgatex Prisma models; nothing outside `modules/orgatex-gateway` imports `dummy-orgatex`. |
| **Client (Vitest + RTL)** | A smoke test that the shell renders; proves the client toolchain inside `npm run check`. |
| **Manual / evidence** | `curl` of the three endpoints (`STEP-18-api-tests.txt`), Swagger screenshot, seed file copied to `evidence/STEP-17-dummy-data.json`. |
| **Gate** | `npm run check` green; server coverage report produced. Coverage targets apply to domain rules, which are minimal here. |

---

### Dependencies

- **Tools installed:** Node 24.21 / npm 11.19 and Docker 29.8 + Compose v5 (Docker Desktop running).
- **npm packages to install** from the public npm registry. The versions are the latest stable at install time and are pinned by `package-lock.json`.
  - Server: `@nestjs/core`, `@nestjs/common`, `@nestjs/platform-express`, `@nestjs/config`, `@nestjs/swagger`, `@nestjs/serve-static`, `class-validator`, `class-transformer`, `prisma`, `@prisma/client`, `reflect-metadata`, `rxjs`.
  - Server dev: `@nestjs/cli`, `@nestjs/testing`, `jest`, `ts-jest`, `supertest`, `tsx` (seed runner).
  - Client: `react@18`, `react-dom@18`, `vite`, `@vitejs/plugin-react`, `vitest`, `@testing-library/react`, `jsdom`.
  - Root dev: `typescript`, `eslint`, `typescript-eslint`, `eslint-plugin-react-hooks`, `prettier`.
- **Docker image:** `postgres:16` from Docker Hub.
- **No other units are needed.** This is the first bolt.

### Technical approach (key decisions in this bolt)

1. **The HTTP loopback adapter (SC-1)** uses `ORGATEX_BASE_URL`. In tests it points at the test app's random port.
2. **Prisma multiSchema:** both schemas are declared now. Only `orgatex` models exist in this bolt; `weighingms` models arrive with 003/004.
3. **Seed:** `prisma/seed/training-scenario.json` → `seed.ts` (transaction: delete orgatex rows, insert from JSON). Wired as the Prisma seed command and `npm run db:seed`.
4. **Status codes:** they live in one table in `domain-error.ts` (e.g. `BATCH_NOT_FOUND → 404`, `ORGATEX_UNAVAILABLE → 503`, `VALIDATION_FAILED → 400`), so later bolts only add rows.
5. **Serving the UI:** `@nestjs/serve-static` serves `client/dist` with `/api*` excluded. In dev, Vite proxies `/api`.
6. **Playwright** is not installed in this bolt; it needs a ~150 MB browser download and there is no UI yet. It is wired in bolt 008 (the first UI) and used fully in 017.
7. **Commits:** Conventional Commits scoped `feat(001-orgatex-integration): …`, made only when you ask.

### Out of scope (later bolts)

- Consumption POST, status → WEIGHING, OrgaTEX fault, `/api/_sim/reset` (002).
- Scales and scanner (003/004), printer (005).
- Station queue and selection rules (006).
- Any station UI (008+).

### Acceptance criteria (for this bolt)

- [ ] `docker compose up -d` then `npm install`, `npm run db:migrate`, `npm run db:seed`, `npm run dev` work on a clean clone; the README documents it
- [ ] The three Dummy OrgaTEX endpoints return the seeded scenario exactly; unknown id → `404 BATCH_NOT_FOUND` in the standard error format
- [ ] `ORGATEX_GATEWAY` resolves to `DummyOrgatexAdapter`, which reads B-24187 over HTTP; failures map to `ORGATEX_UNAVAILABLE`
- [ ] The architecture test enforces the `orgatex` schema boundary
- [ ] `/api/docs` shows the contract
- [ ] `npm run check` is green (format, lint, typecheck, Jest, Vitest)
- [ ] No scenario data in client code; `.env` not committed; no real credentials
