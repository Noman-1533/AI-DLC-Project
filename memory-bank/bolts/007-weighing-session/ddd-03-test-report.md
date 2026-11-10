---
unit: 004-weighing-session
bolt: 007-weighing-session
stage: test
status: complete
updated: 2026-11-10T12:12:00Z
---

# Test Report - Weighing Session (bolt 007)

Scope: stories 001 (start or resume a session), 002 (select the scale automatically), 003 (evaluate the weight against tolerance) and 013 (station status), all server side. Workbook Steps 21-22 server side; their screens come in bolt 009.

## Test Summary

Full gate: `npm run check` with coverage (format, lint, typecheck, server tests, client tests), exit 0.

| Category | Passed | Failed | Skipped | Coverage |
|----------|--------|--------|---------|----------|
| Unit (server `src/**/*.spec.ts`) | 223 | 0 | 0 | weighing domain 100% |
| - of which bolt 007 (`modules/weighing`, `app-config`) | 67 | 0 | 0 | |
| Integration (server `test/*.spec.ts`, real PostgreSQL + dummies over HTTP) | 296 | 0 | 0 | |
| - of which bolt 007 (`weighing-session.api`, `weighing-session.db`) | 37 | 0 | 0 | |
| Security (checks below, included above) | all | 0 | 0 | - |
| Performance (table below, included above) | 5 | 0 | 0 | - |
| Client (Vitest) | 2 | 0 | 0 | - |
| **Total** | **521** (519 server in 37 suites + 2 client) | **0** | **0** | **99.92% lines** |

Bolt 006's suites still pass unchanged apart from the Swagger check rescoped in Implement.

## Acceptance Criteria Validation

| Story | Criteria | Status |
|-------|----------|--------|
| 001 | AC1 Seeded operators listed; default "R. Karim · Shift A"; the operator stays for the session | ✅ server (`GET /api/station/operators`). The picker is UI, bolt 008/009 |
| 001 | AC2 B-24187 → new session (UUID) with operator and startedAt; Blue RSPL seq 1 ACTIVE, the rest PENDING | ✅ |
| 001 | AC3 2 confirmed + quit → same session resumes at seq 3, seq 1-2 kept | ✅ (components confirmed directly in the DB, model decision 5; real confirm is bolt 010) |
| 001 | AC4 Server restart mid-batch → resumes from the database (NFR-4) | ✅ (app closed and booted again) |
| 001 | AC5 COMPLETE session → 409 | ✅ `BATCH_ALREADY_WEIGHED`, nothing written |
| 002 | AC1 Blue RSPL, Red RB, Yellow RGB → `scale-3kg` "3 kg precision", g | ✅ |
| 002 | AC2 Sodium Sulphate, Soda Ash → `scale-32kg` "32 kg floor", kg | ✅ |
| 002 | AC3 2 000 000 mg → 3 kg; 2 000 100 mg → 32 kg | ✅ unit test |
| 002 | AC4 Yellow RGB → Sodium Sulphate switches the session view and live source | ✅ (progression via DB confirm and resume) |
| 002 | AC5 Threshold changed in configuration → selection follows | ✅ domain test + `SCALE_THRESHOLD_MG` config test |
| 003 | AC1 Yellow RGB 94.0 ± 0.5 g: 93.4 cannot confirm; 93.5 / 94.0 / 94.5 ok; 94.6 over | ✅ in domain and API. 93.4 g reports zone NEAR (see Issues) |
| 003 | AC2 Sodium Sulphate 24.000 ± 0.120 kg limits | ✅ |
| 003 | AC3 < 90% under; ≥ 90% below lower limit near | ✅ |
| 003 | AC4 60.0 g → remaining 34.0 g; never negative | ✅ server (`remainingMg`). Status text "DISPENSE — 34.0 g REMAINING" is UI, bolt 009 |
| 003 | AC5 Bar max 125.3 g (×4/3), target at 75%, fill capped | ✅ server (`barMaxMg` 125 333, `fillMg` capped). Target line and caption are UI, bolt 009 |
| 003 | AC6 Negative or over-capacity reading shown, `canConfirm` false | ✅ domain (`OUT_OF_RANGE`). Not over the API: the dummy refuses negative weights |
| 003 | AC7 Live endpoint returns reading + evaluation so the UI decides nothing | ✅ `GET /api/station/sessions/{id}/live` |
| 013 | AC1 All healthy → five entries online with `checkedAt` | ✅ |
| 013 | AC2 One fault → only that entry offline with its code; scales within 2 s | ✅ each of the five faults + a stale scale |
| 013 | AC3 A hanging gateway → bounded response, that entry offline | ✅ (per-check timeout, unit test) |

Evidence: `evidence/STEP-21-22-session-api.txt` (live run, Implement) and `evidence/STEP-22-tolerance-tests.txt` (50 tolerance, zone and scale tests listed, all pass).

## Unit Tests

- `domain/weight-evaluation.spec.ts`: the five Workbook Step 22 weights, the inclusive band, Sodium Sulphate limits, NEAR at exactly 90%, tolerance 0, 94 550 mg judged in mg (OVER), remaining, bar max rounding, fill cap, surplus, negative and over-capacity readings, missing container, offline, fractional or negative targets refused.
- `domain/scale-selection.spec.ts`: the five seeded components, the 2 000 000 / 2 000 100 mg boundary, a changed threshold, `NO_SUITABLE_SCALE` (over capacity, missing scale, no fallback).
- `domain/weighing-session.spec.ts`: start, resume and refuse decisions; active component; resume at seq 3; the strict-sequence guard; `OPERATOR_CHANGE` + `SESSION_RESUMED` events.
- `application/*.spec.ts`: the race path (losing start resumes the winner), `NO_SUITABLE_SCALE` before any write, refusals before selection, scale-list caching, unknown scale, a hanging status check.
- **Added in this stage:**
  - `infrastructure/session.repository.spec.ts`: a P2002 on create becomes `OpenSessionExistsError`; any other error passes through.
  - `shared/config/app-config.spec.ts`: `SCALE_THRESHOLD_MG` and `STATION_STATUS_TIMEOUT_MS` defaults, environment override, and invalid values refused at boot.

## Integration Tests

`server/test/weighing-session.api.spec.ts`, served on a random port with the real dummy gateways and the test database:

- operators; start B-24187 (batch goes to WEIGHING); resume; resume at seq 3; resume after an app restart; COMPLETE → 409; another operator → `OPERATOR_CHANGE`; two simultaneous starts → one session;
- refusals write nothing (unknown operator 404, unknown batch 404, QUEUED batch 409); OrgaTEX down → 503; malformed bodies and ids → 400;
- live view at the five Workbook weights on Yellow RGB, at 60 g, the switch to `scale-32kg`, scale offline (200 with the offline state, ADR-001), `SESSION_NOT_ACTIVE`;
- station status for each of the five faults and a stale scale; Swagger tag.

`server/test/weighing-session.db.spec.ts`: the partial unique index refuses a second ACTIVE session for a batch, and allows any number of COMPLETE sessions beside one ACTIVE and other batches freely (ADR-002).

`server/test/architecture.spec.ts`: weighing reaches other contexts only through the gateway ports and `StationBatchService`; its domain imports nothing from NestJS or Prisma; **added in this stage:** audit events are insert-only (no update or delete on `auditEvent` anywhere in the source).

## Security Tests

No authentication is in scope for bolt 007 (the supervisor PIN is story 009, a later bolt).

| Check | Result |
|-------|--------|
| Request bodies validated (`StartSessionDto`: required strings, max 64, unknown fields refused) | ✅ 400 `VALIDATION_FAILED` |
| Path ids validated (`ParseUUIDPipe`) | ✅ 400 for a malformed session id |
| Refusals leave no trace (no session, no event, batch unchanged) | ✅ |
| One ACTIVE session per batch enforced by the database, not only the code (ADR-002) | ✅ |
| No route under `/api/station` writes a recipe, and none is put/patch/delete (C-01) | ✅ |
| Audit trail is insert-only (architecture rule) | ✅ |
| Context boundaries: no direct access to another context's tables | ✅ |
| Errors use the `{error:{code,message,details}}` envelope, no stack traces | ✅ |
| Training controls (`/api/_sim`) cannot reset WeighingMS sessions (design decision 4) | ✅ |

## Performance Tests

| Metric | Target | Actual | Status |
|--------|--------|--------|--------|
| Start a batch incl. OrgaTEX selection and recipe (NFR-2) | < 3 s | 73 ms (test total) | ✅ |
| Live view per poll (10 Hz budget) | < 100 ms average | 10 polls + setup in 171 ms | ✅ |
| Station status with one hanging gateway | bounded | 54 ms with a 50 ms check timeout | ✅ |
| Stale scale reported offline | ≤ 2 s | offline after the 2 s rule (test 2 146 ms incl. the wait) | ✅ |
| Resume after a restart (NFR-4) | resumes | 213 ms incl. app boot | ✅ |

Measured on the developer machine against the dummies; not a load test.

## Coverage Report

| Area | Statements | Branches | Functions | Lines |
|------|-----------|----------|-----------|-------|
| `modules/weighing/domain` | 100% | 100% | 100% | 100% |
| `modules/weighing/application` | 100% | 90.42% | 100% | 100% |
| `modules/weighing/infrastructure` | 100% | 83.33% | 100% | 100% |
| `modules/weighing/dto` | 100% | 100% | 100% | 100% |
| `modules/weighing` (controller) | 100% | 76.31% | 100% | 100% |
| **Server overall** | 99.86% | 87.37% | 99.67% | 99.92% |

The missed branches are TypeScript decorator metadata (controller) and `??` fallbacks for optional database columns; no line is uncovered. The bolt's targets are met: domain 100% branches, server ≥ 80%.

## Issues Found

| Issue | Severity | Status |
|-------|----------|--------|
| Story 003 AC1 says 93.4 g → "under"; rule D-05 gives zone NEAR (≥ 90% of target, below the band). Both agree it cannot be confirmed (`blockedBy: UNDER_TOLERANCE`). Code and tests follow D-05 | Low | Open - for the human to confirm the reading of the story |
| A negative reading cannot be tested through the API, because the dummy refuses negative weights | Low | Accepted - covered in the domain tests |
| Story 001 AC3 and story 002 AC4 rely on components set CONFIRMED in the database; the real confirm flow is bolt 010, which must repeat these checks end to end | Low | Open - carried to bolt 010 |
| Dev database holds an ACTIVE session for B-24187 from the evidence run | Low | Known - `npm run db:reset` clears it |

## Ready for Operations

- [x] All acceptance criteria met (server side; the UI parts are in bolts 008-009)
- [x] Code coverage > 80%
- [x] No critical/high severity issues open
- [x] Performance targets met
- [x] Security tests passing
