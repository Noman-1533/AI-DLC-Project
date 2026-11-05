---
stage: implement
bolt: 001-orgatex-integration
created: 2026-11-05T11:13:23Z
---

## Implementation Walkthrough: orgatex-integration (bolt 001)

### Summary

The repository is now a runnable npm-workspaces project with three parts:

- **Server:** NestJS 12, PostgreSQL 16 in Docker, Prisma 7.
- **Client:** a React 18 + Vite shell.
- **Quality gate:** one command, `npm run check`.

The training Dummy OrgaTEX serves the batch queue, batch headers and recipes from one JSON seed file. WeighingMS reads them only through `ORGATEX_GATEWAY`, whose `DummyOrgatexAdapter` calls the dummy over HTTP (SC-1).

### Structure Overview

- **One server process hosts both sides of the boundary.**
  - The **dummy layer** (`modules/dummy-orgatex`) plays the external MES. It is the only owner of the `orgatex` PostgreSQL schema.
  - The **WeighingMS side** (`modules/orgatex-gateway`) holds the gateway port and its HTTP adapter.
- **Shared code** (`src/shared`) holds the error model, the typed configuration and the Prisma service.
- **The seed file** under `server/prisma/seed` is the only place scenario data exists.
- **The client** is an empty shell that will be filled from bolt 008.

### Completed Work

**Repository root**

- [x] `package.json` - npm workspaces (`server`, `client`) and the scripts `dev`, `build`, `start`, `check`, `test`, `lint`, `format`, `typecheck`, `db:up`, `db:down`, `db:migrate`, `db:seed`, `db:reset`. It also has an `overrides` entry that keeps a single React 18 copy.
- [x] `tsconfig.base.json` - shared strict TypeScript options
- [x] `eslint.config.mjs` - type-aware typescript-eslint rules (`no-explicit-any`, `no-floating-promises`, `no-unused-vars`, `no-console`), plus react-hooks for the client
- [x] `.prettierrc`, `.prettierignore` - the agreed formatting (2 spaces, single quotes, semicolons, trailing commas, width 100)
- [x] `docker-compose.yml` - PostgreSQL 16 service `weighingms-postgres` on host port 5433, with a named volume and a health check
- [x] `docker/postgres/init/01-create-test-db.sql` - creates the isolated `weighingms_test` database
- [x] `.env.example` - documented environment with training-only local credentials. `.env` is git-ignored.
- [x] `.gitignore` - ignores dependencies, build output, `.env`, the generated Prisma client and test reports
- [x] `README.md` - prerequisites and the run, seed, test and build commands

**Server: build and test configuration**

- [x] `server/package.json` - server scripts. Tests run Jest with ES-module support.
- [x] `server/tsconfig.json`, `server/tsconfig.build.json`, `server/nest-cli.json` - compiler and build configuration (decorators, Node module resolution)
- [x] `server/jest.config.js` - Jest + ts-jest setup, test database setup and coverage scope
- [x] `server/prisma.config.ts` - Prisma 7 configuration: schema, migrations, the seed command and the database URL from the root `.env`

**Server: data and seed**

- [x] `server/prisma/schema.prisma` - the `orgatex` and `weighingms` schemas. It defines the `orgatex` models `batch` and `recipe_component` (integer mg, timestamptz, business IDs) and their status and unit enums.
- [x] `server/prisma/migrations/20261105110410_init_orgatex/` - the first migration, which is committed
- [x] `server/prisma/seed/training-scenario.json` - **the single training-scenario source**:
  - 4 batches and 21 recipe components;
  - B-24187 and B-24188 RELEASED, B-24190 and B-24191 QUEUED;
  - the B-24190 and B-24191 recipes are marked as training filler.
- [x] `server/prisma/seed/load-scenario.ts` - reads and validates the scenario (unique IDs, sequence 1..n, integer mg), then loads it idempotently in one transaction
- [x] `server/prisma/seed.ts` - the `npm run db:seed` entry point

**Server: shared code**

- [x] `server/src/main.ts` - bootstraps the app and logs the API and Swagger URLs
- [x] `server/src/app.setup.ts` - the request pipeline shared by `main.ts` and the tests: `/api` prefix, validation, error filter, Swagger at `/api/docs` and `/api/docs-json`
- [x] `server/src/app.module.ts` - the composition root. It wires config, Prisma, the dummy layer and the gateway, and serves the built UI when `client/dist` exists.
- [x] `server/src/shared/errors/domain-error.ts` - `DomainError` and the single table that maps each error code to an HTTP status
- [x] `server/src/shared/errors/http-exception.filter.ts` - turns every error into `{ error: { code, message, details } }`; unexpected errors are logged and hidden
- [x] `server/src/shared/errors/validation.ts` - global validation (whitelist + forbidNonWhitelisted) that fails with `VALIDATION_FAILED`
- [x] `server/src/shared/config/app-config.ts`, `config.module.ts` - typed environment that is validated at boot
- [x] `server/src/shared/prisma/prisma.service.ts`, `prisma.module.ts` - an injectable Prisma client using the PostgreSQL driver adapter

**Server: Dummy OrgaTEX (training substitute)**

- [x] `server/src/modules/dummy-orgatex/dummy-orgatex.controller.ts` - the three read endpoints, with Swagger documentation
- [x] `server/src/modules/dummy-orgatex/application/dummy-orgatex.service.ts` - maps rows to the contract; unknown ID → `BATCH_NOT_FOUND`
- [x] `server/src/modules/dummy-orgatex/infrastructure/orgatex.repository.ts` - the only code that touches `orgatex` tables
- [x] `server/src/modules/dummy-orgatex/dto/batch.dto.ts`, `recipe.dto.ts` - response shapes and the `stationId` query validation
- [x] `server/src/modules/dummy-orgatex/dummy-orgatex.module.ts` - the module wiring; it exports nothing

**Server: OrgaTEX gateway (WeighingMS side)**

- [x] `server/src/modules/orgatex-gateway/orgatex.gateway.ts` - the `OrgatexGateway` port, its contract types and the `ORGATEX_GATEWAY` token
- [x] `server/src/modules/orgatex-gateway/dummy-orgatex.adapter.ts` - the HTTP adapter (timeout, error mapping, error logging)
- [x] `server/src/modules/orgatex-gateway/orgatex-gateway.module.ts` - binds `ORGATEX_GATEWAY` → `DummyOrgatexAdapter`, using options from config

**Server: tests**

- [x] `server/src/shared/errors/http-exception.filter.spec.ts` - unit tests for the filter and the validation pipe
- [x] `server/src/modules/orgatex-gateway/dummy-orgatex.adapter.spec.ts` - adapter unit tests with mocked `fetch`
- [x] `server/src/modules/dummy-orgatex/application/dummy-orgatex.service.spec.ts` - service unit tests (empty recipe, not-found cases, ISO dates)
- [x] `server/test/dummy-orgatex.api.spec.ts` - Supertest tests for AC1–AC5 and the Swagger contract
- [x] `server/test/orgatex-gateway.api.spec.ts` - the gateway over real HTTP (AC6, SC-1)
- [x] `server/test/architecture.spec.ts` - enforces boundaries B2/B7
- [x] `server/test/seed-scenario.spec.ts` - seed content and validation
- [x] `server/test/test-env.ts`, `test-db.ts`, `test-app.ts`, `global-setup.ts` - point tests at `weighingms_test`, migrate and seed it, and boot the real app pipeline

**Client**

- [x] `client/package.json`, `client/tsconfig.json`, `client/vite.config.ts`, `client/index.html` - the Vite + React 18 + Vitest (jsdom) setup. In dev, Vite proxies `/api` to :3000.
- [x] `client/src/main.tsx`, `client/src/App.tsx` - a neutral placeholder shell with no scenario data
- [x] `client/src/App.test.tsx` - a smoke test that also checks the shell holds no scenario data
- [x] `client/src/api/README.md` - reserves the typed-API-client folder and its rules

**Evidence**

- [x] `evidence/STEP-17-dummy-data.json` - a copy of the seed file
- [x] `evidence/STEP-18-api-tests.txt` - curl output: 200, 404, 400, Swagger and the served UI

### Key Decisions

- **The gateway test drives the real adapter class against a random port.** It also checks that DI binds `ORGATEX_GATEWAY` to `DummyOrgatexAdapter` with options from config. This proves SC-1 without tying the test to port 3000.
- **One shared pipeline (`configureApp`) for production and tests.** The API tests see exactly the prefix, validation, errors and Swagger that production has.
- **Queue order comes from the order of batches in the seed file** (a stored `queue_position`). `componentCount` is derived from the recipe rows, so it can never disagree with the recipe.
- **B-24188 repeats the Teal 4C recipe explicitly in the JSON** rather than referencing it, so the seed file stays plain data.
- **The architecture rule is stricter than the plan's wording.** Nothing outside `dummy-orgatex` may import it, *including* the gateway (only the composition root may). The gateway may not touch Prisma at all.
- **The JSON seed is validated before it is loaded.** Integer mg, sequence 1..n and unique IDs are checked, so bad training data fails fast.

### Deviations from Plan

1. **NestJS 12 is ES-module only.**
   - What changed: Jest runs with Node's `--experimental-vm-modules` flag (wired into `npm test`; no extra package). `npm run build` / `npm start` run normally on Node 24.
   - Why: Jest's CommonJS runtime cannot load NestJS 12 without that flag.
2. **TypeScript is pinned to 6.0.x, not the newest 7.0.**
   - Why: typescript-eslint (< 6.1) and ts-jest (< 7) do not support TypeScript 7 yet. Prisma is pinned to 7.10.1, the latest stable, because npm's `latest` tag currently points to an 8.0 release candidate.
3. **Prisma 7 adds a few files and a package.**
   - What changed: `server/prisma.config.ts` (required by Prisma 7), `@prisma/adapter-pg` (Prisma 7 uses driver adapters) and `dotenv` (so one root `.env` serves the server, the Prisma CLI and the tests).
4. **`concurrently` was added (root dev dependency)** so `npm run dev` can start NestJS and Vite together.
5. **A root `overrides` entry keeps a single React 18 copy.**
   - Why: Prisma Studio pulled React 19 into the repository root, which broke the client test. Prisma Studio officially supports React 18.
6. **The test file layout changed slightly.**
   - What changed: the seed-loader tests live in `server/test/seed-scenario.spec.ts`, and three helper files were added (`test-env.ts`, `test-db.ts`, `test-app.ts`).
   - Why: Jest's global setup cannot import the generated Prisma client, so it seeds through the Prisma CLI.
7. **`jest.config.js` instead of `jest.config.ts`.**
   - Why: a TypeScript Jest config would need `ts-node`.
8. **An `HTTP_ERROR` error code was added** for framework HTTP errors other than 400 and 404 (for example 405), so every error keeps the standard body.

### Dependencies Added

- [x] `@nestjs/core`, `@nestjs/common`, `@nestjs/platform-express` 12.3 - the backend framework
- [x] `@nestjs/config`, `@nestjs/swagger`, `@nestjs/serve-static` 12.x - typed config, the OpenAPI contract, serving the built UI
- [x] `class-validator`, `class-transformer` - request validation
- [x] `@prisma/client`, `prisma`, `@prisma/adapter-pg` 7.10.1 - ORM, migrations and the PostgreSQL driver
- [x] `dotenv` - loads the root `.env` for the Prisma CLI, the seed and the tests
- [x] `reflect-metadata`, `rxjs` - NestJS runtime requirements
- [x] `@nestjs/cli`, `@nestjs/schematics`, `@nestjs/testing`, `jest` 30, `ts-jest`, `supertest`, `tsx`, `@types/*` - server build and tests
- [x] `react`, `react-dom` 18.3, `vite` 8, `@vitejs/plugin-react`, `vitest` 5, `@testing-library/react`, `@testing-library/dom`, `jsdom` - client stack and tests
- [x] `typescript` 6.0, `eslint` 10, `typescript-eslint`, `eslint-plugin-react-hooks`, `prettier`, `concurrently` - root tooling
- [x] Docker image `postgres:16`

### Developer Notes

- **First run:** `cp .env.example .env`, `npm install`, `npm run db:up`, `npm run db:migrate`, `npm run db:seed`, `npm run dev`.
- **The generated Prisma client** in `server/src/generated` is git-ignored and recreated by `npm install` (postinstall) and `npm run build`.
- **Tests never touch the dev database.** `test-db.ts` refuses to seed anything except `weighingms_test`.
- **The `weighingms` schema exists in config but has no tables yet.** Its first models arrive with units 003/004.
- **Verified:**
  - `npm run check` passes: 7 Jest suites with 52 tests, and 1 Vitest file with 2 tests.
  - `npm run build && npm start` serves `/api`, `/api/docs` and the UI on :3000.
  - `npm run dev` serves the UI on :5173 and proxies `/api`.
