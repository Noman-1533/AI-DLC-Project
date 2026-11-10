---
stage: test
bolt: 006-batch-recipe-management
created: 2026-11-10T11:14:48Z
---

## Test Report: batch-recipe-management (bolt 006)

### Summary

- **Tests**: 410/410 passed (server Jest 408 in 27 suites, client Vitest 2)
- **Coverage (server, Jest)**: 99.79% lines, 99.71% statements, 99.56% functions, 85.31% branches. The batches domain, DTOs and container loader are at 100% branches; the remaining branch gaps in the batches module (controller, service and repository constructors) are TypeScript decorator metadata.
- **Quality gate**: Prettier, ESLint (type-aware), TypeScript, Jest and Vitest all green
- **Defects found in this stage**: none. The review added 5 tests (see Test Files).

### Test Files

New in this bolt:

- [x] `server/test/station-batches.api.spec.ts` - the station API through the real Dummy OrgaTEX over HTTP (`createServedTestApp`), 20 tests:
  - **Queue:** the four seeded batches in order with the prototype values and flags; `receivedAt` is the time of the fetch; OrgaTEX down → `503 ORGATEX_UNAVAILABLE` with no items.
  - **Selection:** B-24187 → WEIGHING with the header and the full recipe; the queue then shows WEIGHING; selecting again is a resume that still returns the recipe; **new:** two selections sent at once both succeed and leave B-24187 WEIGHING; **new:** B-24188 can be selected and B-24187 is unaffected; B-24190 QUEUED → `409` with status QUEUED and no change; a WEIGHED batch (after a real consumption posting) → `409` with status WEIGHED; unknown → `404`; OrgaTEX down → `503` and the batch stays RELEASED; answer within 3 s.
  - **Recipe:** B-24187 equals the scenario table row for row; **new:** B-24188 has a container on every line; B-24190 loads with every line `CONTAINER_MISSING`; a tare changed in the seed shows after reseeding; unknown → `404`, OrgaTEX down → `503`; the container master list.
  - **Contract:** Swagger lists exactly the four station routes under "Station: batches"; no route edits a recipe.
- [x] `server/src/modules/batches/application/station-batch.service.spec.ts` - mocked gateway, 15 tests: call order batch → recipe → WEIGHING; resume makes no status change; QUEUED/WEIGHED/CANCELLED refused with nothing else called; a recipe failure stops before the status change; `BATCH_NOT_FOUND` and other errors pass through; `BATCH_ALREADY_WEIGHED` → `BATCH_NOT_RELEASED` (WEIGHED); empty queue; nothing cached; recipe merge and container list.
- [x] `server/src/modules/batches/domain/station-batch.spec.ts` - 10 tests: flags and the start/resume/refuse decision for all five statuses.
- [x] `server/src/modules/batches/domain/station-recipe.spec.ts` - 5 tests: merge, one or all lines without a container, sequence order without changing the input, empty recipe.

Changed:

- [x] `server/test/seed-scenario.spec.ts` - 7 new tests: the five invalid container-master cases, the B-24187/B-24188 assignments, a scenario without the `weighingms` section.
- [x] `server/src/modules/orgatex-gateway/dummy-orgatex.adapter.spec.ts` - **new:** one debug line per call with method, path and status only; the Idempotency-Key and the body are never logged.
- [x] `server/test/architecture.spec.ts` - batches reaches OrgaTEX only through the gateway port and module; no dummy, adapter or `orgatex` Prisma model.

The suites from bolts 001-005 pass unchanged.

### Acceptance Criteria Validation

**Story 001 - view station batch queue**
- ✅ **The four seeded batches with batch, order, machine, fabric, shade, component count and status (B-24187 · SO-9931 · JET-04 · 100% CTN knit · 480 kg · Teal 4C · 5 · RELEASED)**: API test, live evidence
- ✅ **RELEASED → `isSelectable`; WEIGHING → `isResumable`; QUEUED, WEIGHED, CANCELLED → neither**: domain test for all five statuses; API test and live evidence for RELEASED, WEIGHING and QUEUED
- ✅ **`receivedAt` on a successful fetch**: API and service tests, live evidence
- ✅ **OrgaTEX unavailable → `503 ORGATEX_UNAVAILABLE`, no stale data**: API and service tests, live evidence
- ✅ **Edge case, empty queue → `{ items: [] }`**: service test (no seeded station is empty)

**Story 002 - select released batch**
- ✅ **B-24187 RELEASED → reads the batch and the recipe, sets WEIGHING through the gateway, returns the header**: service test (call order), API test, live evidence (`GET /batches/B-24187`, `GET …/recipe`, `POST …/status`)
- ✅ **B-24190 QUEUED → `409 BATCH_NOT_RELEASED` "Batch not released", no status change**: API test, live evidence. *No session exists yet; session creation comes in bolt 007.*
- ✅ **Unknown id → `404 BATCH_NOT_FOUND`**: API test, live evidence. *The API message is "Batch B-99999 not found"; the "Batch not found" toast belongs to the screen in bolt 008.*
- ✅ **B-24187 WEIGHING selected again → resume, no status change**: API and service tests, live evidence
- ✅ **After selection the queue shows WEIGHING**: API test, live evidence
- ✅ **Edge cases, WEIGHED → `409`; two quick selections → idempotent**: API tests (one after the other, and at the same moment)

**Story 003 - load recipe with lot and container**
- ✅ **Exactly 5 lines in sequence 1-5 matching the scenario table**: API test compares every field of every row, live evidence
- ✅ **Shade and component count**: API test, live evidence
- ✅ **Yellow RGB → LOT 2026-0387, CONTAINER C-12, tare 214 000 mg; Sodium Sulphate → D-03, 1 850 000 mg**: API test, live evidence
- ✅ **Tare changed in the seed → changes without a code change (NFR-15)**: API test reseeds C-12 at 230 000 mg, then restores it
- ✅ **Recipe available in ≤ 3 s on selection (NFR-2)**: API test (well under 1 s locally)
- ✅ **No endpoint edits a recipe (C-01)**: Swagger route check plus a `PUT` refused with `404`
- ✅ **Edge case, component with no container → loads, flagged `CONTAINER_MISSING`**: domain test and API test (B-24190), live evidence

### Issues Found

None. The new tests passed on the first run.

### Notes

- **Two selections at the same moment** both read RELEASED, so both answer `isResume: false`; the Dummy OrgaTEX treats the second WEIGHING request as a no-op and the batch ends up WEIGHING once. Bolt 007 should keep this in mind when it starts a session on selection, so a double tap does not create two sessions.
- The UI texts in the stories ("Queue received from OrgaTEX at hh:mm", "Batch not found", "Recipe · Teal 4C") are rendered by the Select-batch screen in bolt 008; this bolt provides the data behind them.
- The container master is loaded by `npm run db:seed`, not by the training reset (plan decision 3), so the reset never undoes a tare an instructor changed in the seed.
