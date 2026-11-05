---
stage: test
bolt: 001-orgatex-integration
created: 2026-11-05T12:29:07Z
---

## Test Report: orgatex-integration (bolt 001)

### Summary

- **Tests**: 54/54 passed (server Jest 52 in 7 suites, client Vitest 2 in 1 file)
- **Coverage (server, Jest)**: 98.83% lines, 98.45% statements, 97.67% functions, 77.22% branches
- **Quality gate**: `npm run check` green (Prettier, ESLint type-aware, TypeScript, Jest, Vitest)
- **Database**: integration suites run against the isolated `weighingms_test` database; Jest global setup migrates and reseeds it from the single scenario file

### Test Files

- [x] `server/test/dummy-orgatex.api.spec.ts` - Supertest against the real Nest app: queue, header and recipe payloads equal the seed (AC1–AC3); unknown and lower-case ids → `404 BATCH_NOT_FOUND`; invalid or unknown query parameters → `400 VALIDATION_FAILED`; unknown route → `404 NOT_FOUND` in the standard error format (AC4); a batch removed from a fixture copy of the seed disappears (AC5); the three endpoints appear in `/api/docs-json` (14 tests)
- [x] `server/test/orgatex-gateway.api.spec.ts` - `ORGATEX_GATEWAY` resolves to `DummyOrgatexAdapter` configured from `ORGATEX_BASE_URL`; the adapter reads the queue, the B-24187 header and recipe over real HTTP on a random port; 404 → `BATCH_NOT_FOUND`; unreachable host → `ORGATEX_UNAVAILABLE` (AC6, SC-1) (5 tests)
- [x] `server/test/architecture.spec.ts` - Only the dummy's infrastructure folder touches the `orgatex` models; nothing but the composition root imports the dummy; the gateway never uses the database (4 tests)
- [x] `server/test/seed-scenario.spec.ts` - The scenario file is valid (unique ids, seq 1..n, integer mg), holds the approved B-24187 recipe and the D-04 statuses; the validator rejects fractional quantities, duplicate ids and out-of-order sequences (6 tests)
- [x] `server/src/modules/orgatex-gateway/dummy-orgatex.adapter.spec.ts` - Adapter unit tests with a stubbed fetch: URLs and encoding, 404 mapping, 5xx / network error / timeout / malformed body → `ORGATEX_UNAVAILABLE` (9 tests)
- [x] `server/src/modules/dummy-orgatex/application/dummy-orgatex.service.spec.ts` - ISO-8601 serialisation of `releasedAt`, empty recipe, `BATCH_NOT_FOUND` for both lookups (3 tests)
- [x] `server/src/shared/errors/http-exception.filter.spec.ts` - Every error kind maps to the `{ error: { code, message, details } }` body with the right status; unexpected errors become `500 INTERNAL_ERROR` without leaking internals (7 tests)
- [x] `client/src/App.test.tsx` - The station shell renders and contains no scenario data (2 tests)

### Acceptance Criteria Validation

- ✅ **Clean-clone setup documented**: `README.md` documents `db:up`, `npm install`, `db:migrate`, `db:seed`, `dev`; all were run during this bolt
- ✅ **Three Dummy OrgaTEX endpoints return the seed exactly; unknown id → `404 BATCH_NOT_FOUND`**: covered by `dummy-orgatex.api.spec.ts` and the curl evidence in `evidence/STEP-18-api-tests.txt`
- ✅ **`ORGATEX_GATEWAY` → `DummyOrgatexAdapter` over HTTP; failures → `ORGATEX_UNAVAILABLE`**: covered by `orgatex-gateway.api.spec.ts` and the adapter unit tests
- ✅ **Architecture test enforces the `orgatex` schema boundary**: `architecture.spec.ts`
- ✅ **`/api/docs` shows the contract**: Swagger JSON test plus a live check (`/api/docs` → 200)
- ✅ **`npm run check` green**: exit code 0 on 2026-11-05
- ✅ **No scenario data in client code; `.env` not committed; no real credentials**: the only scenario ids in `client/src` are inside the negative assertion of `App.test.tsx`; `.env` is matched by `.gitignore` and untracked; `.env.example` holds training-only values
- ✅ **Bolt test expectations** (Supertest 200/404 against `weighingms_test`, adapter failure → `ORGATEX_UNAVAILABLE`, smoke gate green): all met

### Issues Found

- **Branch coverage is 77.22%**, below an 80% reading of the "server ≥ 80%" target if it is applied to branches. Lines, statements and functions are all above 97%. Most uncovered branches are compiler-generated decorator-metadata checks on constructor and decorator lines (controller, service, repository, DTOs, Prisma service), which no test can reach. The real untested paths are small: a non-integer environment variable in `app-config.ts`, a thrown non-`Error` value in the exception filter, and a validation error without constraints in `validation.ts`.
- **"Domain 100% branches"** does not apply yet: this bolt has no domain layer (the weighing domain arrives in later bolts).
- **Environment note**: the PostgreSQL container had stopped between stages, so the first test run failed in global setup with `P1001`. After `npm run db:up` every run passed. No code defect.

### Notes

- Server tests need Docker running; `npm run db:up` starts PostgreSQL and waits for it to be healthy.
- Jest runs in band because the integration suites share `weighingms_test` and reseed it.
- The coverage report excludes generated Prisma code, `main.ts` and Nest module wiring files, as configured in `server/jest.config.js`.
