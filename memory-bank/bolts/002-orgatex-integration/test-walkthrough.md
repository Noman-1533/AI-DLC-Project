---
stage: test
bolt: 002-orgatex-integration
created: 2026-11-06T06:08:04Z
---

## Test Report: orgatex-integration (bolt 002)

### Summary

- **Tests**: 134/134 passed (server Jest 132 in 10 suites, client Vitest 2)
- **Coverage (server, Jest)**: 99.49% lines, 99.31% statements, 98.96% functions, 83.46% branches
- **Quality gate**: `npm run check` green (Prettier, ESLint type-aware, TypeScript, Jest, Vitest)
- **Defects found and fixed in this stage**: 1 (concurrent replay of one Idempotency-Key; see Issues Found)

### Test Files

New or extended in this bolt:

- [x] `server/test/dummy-orgatex-write.api.spec.ts` - Supertest, story 002 (28 tests):
  - **Status:** RELEASED → WEIGHING shown in the queue; a repeat is a no-op; QUEUED → 409 `BATCH_NOT_RELEASED`; WEIGHED → 409 `BATCH_ALREADY_WEIGHED`; bad bodies → 400; unknown batch → 404.
  - **Consumption:** 5 lines → 200 receipt and the batch WEIGHED; a RELEASED batch is accepted; a replay returns the identical receipt with one posting in the database.
  - **Consumption errors:** a missing key → 400 with nothing stored; same key with a different body → 409 `IDEMPOTENCY_CONFLICT`; a new key on a WEIGHED batch → 409; QUEUED → 409; unknown → 404; seven invalid bodies → 400, each naming the field.
  - **Postings read:** returns the stored lines, filters by batch, and rejects an invalid filter.
- [x] `server/test/orgatex-consumption-race.spec.ts` - **new in this stage** (5 tests). Real concurrent transactions in PostgreSQL:
  - 8 simultaneous posts with one key get one receipt and store one posting.
  - 8 simultaneous posts with different keys: one wins and seven get `BATCH_ALREADY_WEIGHED`.
  - The repository's two conflict errors and an unexpected database error each roll back completely.
- [x] `server/test/dummy-orgatex-sim.api.spec.ts` - Supertest, story 003 (15 tests):
  - **Fault switch:** its state can be read; each of the 5 batch endpoints answers 503 `ORGATEX_UNAVAILABLE` while it is on; a faulted dummy changes no data; turning it off restores the endpoints with data intact; the `/api/_sim` controls keep working during the fault; bad switch bodies → 400.
  - **Reset:** restores the seed, removes postings and clears the fault; a key can be reused after a reset.
  - **Swagger:** marks every `/api/_sim` operation as training-only.
- [x] `server/test/orgatex-gateway.api.spec.ts` - `ORGATEX_GATEWAY` over real HTTP (9 tests): sets WEIGHING; posts consumption, and a retry returns the same receipt; business codes pass through; all five operations raise `ORGATEX_UNAVAILABLE` while the fault is on.
- [x] `server/test/architecture.spec.ts` - 6 rules: covers the new `orgatex` tables; production-path code never mentions `_sim`; only dummy modules join the training reset.
- [x] `server/src/modules/orgatex-gateway/dummy-orgatex.adapter.spec.ts` - adapter with stubbed fetch (21 tests): POST bodies and the Idempotency-Key header, pass-through of five business codes, and every outage form mapped to `ORGATEX_UNAVAILABLE`.
- [x] `server/src/modules/dummy-orgatex/application/dummy-orgatex.service.spec.ts` - service rules (20 tests):
  - the status rules;
  - four malformed keys;
  - replay and conflict;
  - both concurrency recoveries;
  - a change of batch state during the post;
  - unexpected errors;
  - a body hash that ignores key order.

Unchanged and still passing: `dummy-orgatex.api.spec.ts` (15), `seed-scenario.spec.ts` (6), `http-exception.filter.spec.ts` (7), `client/src/App.test.tsx` (2).

### Acceptance Criteria Validation

**Story 002-accept-consumption-write-back**
- ✅ **AC1, B-24187 to WEIGHING through the gateway, shown in `GET /api/batches`**: gateway and Supertest tests; live curl in `evidence/STEP-16-api-contract.txt` §3
- ✅ **AC2, 5 lines + key → 200 receipt, stored, batch WEIGHED**: Supertest with a database count (1 posting, 5 lines); curl §4 and §7
- ✅ **AC3, same key → original receipt, no second posting**: sequential replay (Supertest), 8 truly concurrent replays (race spec), and through the gateway; curl §5
- ✅ **AC4, no key → 400 `VALIDATION_FAILED`**: Supertest, with nothing stored; curl §6
- ✅ **AC5, stored posting readable through the training read**: Supertest; curl §7
- ✅ **Edge cases, same key with a different body → 409 `IDEMPOTENCY_CONFLICT`, QUEUED → 409 `BATCH_NOT_RELEASED`**: Supertest, gateway; curl §3, §6

**Story 003-simulate-orgatex-outage-and-reset**
- ✅ **AC1, fault on → every endpoint 503, gateway raises `ORGATEX_UNAVAILABLE`**: 5 endpoints in Supertest and 5 gateway operations; curl §8
- ✅ **AC2, fault off → endpoints work with data intact**: Supertest; curl §8
- ✅ **AC3, reset → B-24187 RELEASED, no postings**: Supertest; curl §9
- ✅ **AC4, production code never calls `/api/_sim`**: architecture rule

**Bolt expectations**
- ✅ **Supertest 200, identical replay, 400 without key, 409 key conflict, 404 unknown batch**
- ✅ **Fault on/off and reset**
- ✅ **U-06 decision recorded**: implementation plan (decision 1) and walkthrough
- ✅ **Coverage, server ≥ 80%**: 99.49% lines and 83.46% branches. This bolt still has no domain layer, so the "domain 100% branches" target does not apply yet.
- ✅ **`npm run check` green**

### Issues Found

1. **Defect, fixed: a concurrent replay could get the wrong answer.**
   - **How it was found:** coverage showed that the repository's error branch never ran. The Implement-stage test fired three same-key requests through Supertest, but they effectively ran one after another, so the race never happened.
   - **What went wrong in a real race:** the second request waits on the batch row. When it continues, the batch is already WEIGHED, so it raised `BatchNotPostableError`, and the service answered **409 `BATCH_ALREADY_WEIGHED` instead of replaying the original receipt**. Exactly-once storage still held; only the replay answer was wrong. This matters for bolt 014, where Retry after an ambiguous timeout must get the original receipt.
   - **Fix:** after either repository conflict, the service first looks for a posting with the same key and replays it if one exists.
   - **Proof:** the new race spec. With the fix temporarily removed, its one-key test fails with exactly that 409; with the fix, it passes.
   - **Correction:** the Implement walkthrough's claim that a test proved the concurrent case was not accurate at the time; it is corrected below.
2. No other issues.

### Notes

- The race spec calls the service and repository directly, not over HTTP, so that transactions really overlap. The HTTP path is covered by the Supertest suites.
- The remaining uncovered branches are mostly compiler-generated decorator checks. The real untested paths, as in bolt 001, are in `app-config.ts` and the exception filter.
- The fault switch is in memory and per app instance. The test suites reset it in `beforeEach`.
