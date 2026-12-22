---
stage: test
bolt: 012-weighing-session
created: 2026-12-22T17:10:00Z
---

## Test Report: weighing-session (bolt 012)

### Summary

- **Server tests:** 681/681 pass in 44 suites, 65 more than before this bolt (616); 8 of them were added in this stage.
- **Client tests:** 208/208 pass (unchanged). The full gate `npm run check` passes.
- **Process tests:** `npm run test:process` passes 2/2. One is new in this stage: an override survives a hard kill after its `201` (NFR-3).
- **Coverage** (`npm run test:cov`), server: 99.54 % statements, 87.78 % branches, 99.26 % functions, 99.72 % lines.
  - **Weighing domain:** 100 % on all four measures, including the two new policies (the 100 % branch target).
  - **Weighing application layer:** 99.73 % statements, 100 % lines.
  - **Weighing infrastructure:** 98.5 % statements, 99.11 % lines.
- **Security (NFR-12, NFR-13):**
  - the PIN is verified against a salted scrypt hash;
  - a capturing logger on every level, plus `console`, `stdout` and `stderr` spies, response bodies and audit events, never contain the PIN, for wrong, malformed, unknown-supervisor and correct attempts;
  - the supervisor list never returns a hash.
- **Evidence:**
  - `evidence/STEP-24-overshoot-test.png`: 41/41 Step 24 tests, rendered;
  - `evidence/STEP-24-overshoot-decision.md`: the test section is now filled in.

### Test Files

**Domain (pure)**
- [x] `domain/override-policy.spec.ts` (18):
  - **SurplusPolicy:** 96.4 g → 2 400 mg and 26 tenths; 94.5 / 94.6 g; half-up rounding (5.045 % → 5.0, 5.05 % → 5.1); no target.
  - **The evaluation while over:** surplus, the four actions, override available; back in the band; a wrong dyestuff while over (no override).
  - **Applicability:** 8 cases on both sides and every blocked case; offline; the decision (applicable / `422` / `409`); actions only while OVER.
- [x] `domain/weighing-session.spec.ts` (+6):
  - `liveTransition`: open, once, close on OK or NEAR, offline no-op, request dropped only in the band;
  - `withCleared` (all three variants), `withOverrideRequest`;
  - quit clears both;
  - the override record and events.

**Application and infrastructure**
- [x] `application/component-commands.service.spec.ts` (+4, this stage):
  - an all-space reason is refused by the service itself, before any device call;
  - an unknown supervisor is verified against **one cached dummy hash**, then refused;
  - success writes OVERRIDE then COMPONENT_CONFIRMED, with the trimmed reason and the supervisor on the record;
  - request `409` in the band; cancel without a request writes nothing.
- [x] `application/live-evaluation.service.spec.ts` (+4, this stage):
  - the OVERSHOOT payload;
  - no re-open while an episode is open; close and request drop back in the band;
  - a failed episode write is logged and the live answer still comes back;
  - another screen opened the episode first.
- [x] `infrastructure/scrypt-pin-hasher.spec.ts` (7): format, salted, right/wrong/empty PIN, 5 malformed hashes refused without throwing.

**Integration, database and process**
- [x] `test/weighing-override.api.spec.ts` (23, real database and dummy scales): the 23 tests listed under Acceptance Criteria below.
- [x] `test/insert-only.db.spec.ts` (+4): the CHECK refuses OVERRIDDEN without supervisor or reason, and IN_TOLERANCE with them; it accepts a valid OVERRIDDEN row.
- [x] `test/confirm-durability.process.spec.ts` (+1, this stage): the built server is killed hard right after an override's `201`; the OVERRIDDEN record (supervisor, reason) and the OVERRIDE and COMPONENT_CONFIRMED events are there.
- [x] Updated in Implement: bolt 007/010 fixtures and exact-match expectations for the new fields; `test-db.ts` resets supervisors and gains `addTestSupervisor`. Test PINs are generated per run, and none is written in the test code.

### Acceptance Criteria Validation

**Story 008: detect overshoot and surplus**
- ✅ **AC1, Yellow RGB at 96.4 g → zone over, `surplusMg` 2 400, +2.6 %; the status and panel data:**
  - API and domain tests (`surplusMg` 2 400, `surplusPctTenths` 26);
  - the status text "OVER TOLERANCE — SURPLUS +2.4 g" comes from the existing status line (bolt 009), and the panel text comes with bolt 013.
- ✅ **AC2, a normal confirm while over → `422 OUT_OF_TOLERANCE`:** API test.
- ✅ **AC3, removing material back into the band → OK, `canConfirm` true, no longer flagged:** API test (confirm then `201`).
- ✅ **AC4, the evaluation lists the recovery actions:** REMOVE_MATERIAL, RETARE, QUIT, SUPERVISOR_OVERRIDE; API and domain tests.
- ✅ **AC5, no other component's target is recalculated:** API test across an overshoot and an override (ADR-005).
- ✅ **AC6, OVERSHOOT once per episode:** API test with concurrent polls; a new event after leaving OVER and after a re-tare.
- ✅ **Edge case, exactly at the upper limit → OK, no overshoot:** 94.5 g tests.

**Story 009: supervisor override**
- ✅ **AC1, within tolerance → `409 OVERRIDE_NOT_APPLICABLE`:** API tests (request and override; also with a valid PIN).
- ✅ **AC2, wrong PIN → `403 INVALID_SUPERVISOR_PIN`, no record, OVERRIDE_REFUSED without the PIN:** API test. An unknown supervisor is answered the same way.
- ✅ **AC3, empty reason → `400 VALIDATION_FAILED`:** API tests (empty, missing, too long) and a service test (all spaces).
- ✅ **AC4, correct PIN and reason → OVERRIDDEN record with supervisor, reason and time; OVERRIDE event; progression continues:** API test, plus the durability process test.
- ✅ **AC5, the PIN never in a log line or API response; PINs stored hashed:** the log-capture API test; scrypt hasher tests; the seed and scenario validation refuse anything but a hash.
- ✅ **AC6, an override pending → the session view shows the request:** API tests. The session and live views carry `overrideRequest`; the UI shows "OVERRIDE REQUESTED — AWAITING SUPERVISOR" in bolt 013.
- ✅ **Edge case, the weight goes back into the band during PIN entry → `409` and a normal confirm is offered:** API tests. The override is refused in the band whatever the PIN, and the request is dropped.

**Bolt expected outcome**
- ✅ **The WB-24 training rule was decided by the team and recorded as an ADR:** ADR-005 and `STEP-24-overshoot-decision.md`.
- ✅ **96.4 g → surplus +2.4 g (+2.6 %), confirm blocked; recovery by removal works.**
- ✅ **Override: `409` in band, `403` wrong PIN, `400` no reason, OVERRIDDEN record on success; the PIN is never logged.**

**Workbook Step 24**
- ✅ `STEP-24-overshoot-decision.md` (observed problem → business rule → implementation → test).
- ✅ `STEP-24-overshoot-test.png`.
- ⏳ `STEP-24-overshoot-ui.png`: needs the overshoot panel, so it comes with bolt 013.

### Issues Found

1. **Fixed in this stage: misleading test titles.** The evidence image showed the applicability table's titles printing the weight in place of yes/no ("94.0 g (in the band) → available 94000"). The assertions were right; the parameter order is now fixed and the image recaptured.
2. **Fixed in this stage: dead code.** `SupervisorRepository.findName` was never used; it is removed.
3. **Remaining uncovered branches** are minor fallbacks:
   - `?? []` for a scenario without supervisors;
   - the default order in the supervisor list;
   - the `CONFIRM_BLOCKED` out-of-range variant and a session-not-found path already covered at API level by bolt 010.

   Controller and DTO branch counts come from decorator metadata, as in bolts 007 and 010.
4. **From Implement, still to note:** two migrations (Deviation 2), and cancel as a `POST` action (Deviation 1).

### Recommendations

- **Bolt 013:**
  - the overshoot panel (surplus and %, the recovery actions, without the prototype's recalculation table);
  - the "OVERRIDE REQUESTED — AWAITING SUPERVISOR" status;
  - the PIN and reason dialog (`GET /api/station/supervisors`, `POST …/override`);
  - capture `STEP-24-overshoot-ui.png`.
- **Bolt 014:** "all within tolerance = NO" for a batch with an OVERRIDDEN record (BR-13), from the record's `result`.
