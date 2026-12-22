---
stage: test
bolt: 010-weighing-session
created: 2026-12-22T12:50:00Z
---

## Test Report: weighing-session (bolt 010)

### Summary

- **Server tests:** 617/617 pass in 42 suites (Jest). That is 98 more than before this bolt (519), and 14 more than at the Implement checkpoint.
- **Client tests:** 173/173 pass (Vitest, unchanged). The full gate `npm run check` passes: format, lint, typecheck, server and client tests.
- **Coverage** (`npm run test:cov`), server as a whole: 99.77% statements, 87.81% branches, 99.18% functions, 99.87% lines.
  - **Weighing domain:** 100% statements, branches, functions and lines, in all five files (the 100% branch target).
  - **Weighing application layer:** 99.66% statements, 90.44% branches, 100% lines.
  - **Weighing infrastructure:** 98.76% statements, 98.55% lines.
  - The server target (≥ 80%) is met everywhere.
- **Integration tests:** 33 API tests on the real database, driving the dummies through `/api/_sim`, plus 8 database-level tests of the insert-only trigger.
- **Durability test (NFR-3):** 1/1 passes. The built server runs as a child process, is killed hard right after the `201`, and the record is still there. A fresh process then resumes at the next component.
- **Security:** inputs are validated (`400` before any database access), the client cannot supply the weight (T-05), and the database refuses changes to records and events (ADR-004). There is no authentication in the training build.
- **Performance:** no load test in this bolt. Each confirm takes one scale read and one short transaction; in the evidence run, a confirm took about 100 ms end to end, including the next tare.
- **Evidence:** `evidence/STEP-25-transaction.json` and `evidence/STEP-23-progression-log.txt`.

### Test Files

**Domain (pure)**
- [x] `domain/component-command-policy.spec.ts` (16):
  - each sequence refusal in order, and the all-confirmed case;
  - the 6 combinations of identity state and `requireDyestuffScan`;
  - scan outcomes: match, mismatch, trimming, exact case, batch ids.
- [x] `domain/weighing-session.spec.ts` (+7):
  - the Step 25 record snapshot;
  - progression 3 → 4 and the event payload;
  - the last confirm, with `next` null;
  - refusals for a component that is not active or has no container;
  - the last scan winning, and quit;
  - a new component starting UNVERIFIED.
- [x] `domain/weight-evaluation.spec.ts` (+2): identity in `canConfirm`, and the full `blockedBy` order SCALE_OFFLINE → CONTAINER_MISSING → IDENTITY → OUT_OF_RANGE → tolerance.

**Application (mocked ports)**
- [x] `application/component-commands.service.spec.ts` (17):
  - container missing before any scale read;
  - a required scan refused even with the scale offline; a verified component confirmed;
  - an unexpected scale error → `503`; a scale missing from the catalog;
  - one save, then the next tare, after the commit;
  - a failed next tare → `nextTare.ok: false`, and the record stands;
  - the last component;
  - a concurrent change → `409` with the winner's record id, or a null record id;
  - other save errors pass through;
  - verify with OrgaTEX down; batch ids from the queue and from the session itself;
  - re-tare `503` saves nothing; quit with the scale offline; unknown session.
- [x] `application/session.service.spec.ts` (+2): start copies the colour and tares **after** the create; resume tares, and when every component is confirmed there is nothing to tare.
- [x] `application/live-evaluation.service.spec.ts` (+1, 1 changed): all confirmed → `200` with nulls and no scale read; a COMPLETE session → SESSION_NOT_ACTIVE.

**Infrastructure and configuration**
- [x] `infrastructure/session.repository.spec.ts` (+2): a duplicate record → `ComponentChangedError`; other errors pass through.
- [x] `shared/config/app-config.spec.ts` (+9): `REQUIRE_DYESTUFF_SCAN` defaults to false; true and false are accepted in any case; `yes`, `1`, empty and `on` stop the boot.

**Integration and process**
- [x] `test/weighing-commands.api.spec.ts` (33): the Supertest suite listed under Acceptance Criteria below.
- [x] `test/insert-only.db.spec.ts` (8):
  - raw UPDATE and DELETE on both tables are refused with `insert-only table: <table>`;
  - Prisma `updateMany` and `deleteMany` are refused too;
  - deleting a session with events is refused through the cascade;
  - a session with a record cannot be deleted;
  - an INSERT still works.
- [x] `test/confirm-durability.process.spec.ts` (1): the NFR-3 and NFR-4 run described in the Summary.

### Acceptance Criteria Validation

**Story 004 - tare and re-tare**
- ✅ **AC1, tared when a component becomes active, weighed-now 0:**
  - start, resume and the next component after a confirm all tare after the commit (`tare` and `nextTare` in the answers);
  - after a quit and resume the live reading is 0;
  - Step 23 log: `nextTare ok: true` four times.
- ✅ **AC2, re-tare zeroes the scale and logs RETARE (operator, time, seq):** API test, including in overshoot; three RETARE events in the Step 23 log.
- ✅ **AC3, re-tare of a confirmed component → `409`:** API test (`ALREADY_CONFIRMED`).
- ✅ **AC4, the record stores the container tare (214 000 mg):** Step 25 record and database row.
- ✅ **AC5, scale offline → `503`, nothing logged:** API test (the audit trail is unchanged).

**Story 005 - verify dyestuff by scan**
- ✅ **AC1, DYE-4471 → verified + SCAN_VERIFIED:** API test.
- ✅ **AC2, a wrong code → mismatch with the expected code; `canConfirm` false until the right scan:**
  - API test: MISMATCH with `expectedCode` DYE-4471; live `blockedBy: IDENTITY_MISMATCH`;
  - the right scan then confirms (`201`).
  - The words "Wrong dyestuff — expected DYE-4471" are drawn by the UI in bolt 011.
- ✅ **AC3, confirm after a mismatch → `409 IDENTITY_NOT_VERIFIED`:** API test.
- ✅ **AC4, scanning optional by default; a mismatch always blocks:** the 6 policy combinations; the service test with the scan required.
- ✅ **AC5, the session view exposes name, code, colour, lot, container, tare and scale:** Step 23 API test (Blue RSPL `#1f4fa8`).

**Story 006 - confirm**
- ✅ **AC1, Yellow RGB at 94.2 g → an insert-only record with every snapshot field:** API test and `STEP-25-transaction.json`. The `201` body, the database row and the COMPONENT_CONFIRMED event agree.
- ✅ **AC2, 93.4 g or 94.6 g → `422 OUT_OF_TOLERANCE`, no record:** API tests (CONFIRM_BLOCKED logged). 93.5, 94.0 and 94.5 g → `201`.
- ✅ **AC3, scale offline → `503`, no record:** API test.
- ✅ **AC4, the server decides (T-05):** confirm takes no body. A body claiming `weightMg: 94000, canConfirm: true` at a real 60 g is answered `422`.
- ✅ **AC5, records cannot be changed:** there is no endpoint, the repository is read only, and the database refuses (`insert-only.db.spec.ts`).
- ✅ **AC6, killed right after the answer, the record exists after restart (NFR-3):** `confirm-durability.process.spec.ts`. The story says `200`; the approved design answers `201`.

**Story 007 - progression and quit**
- ✅ **AC1, Blue confirmed at 1241.5 g → CONFIRMED with its actual, Red ACTIVE and tared:**
  - `STEP-23-progression-log.txt`; the durability test (actual 1 241 500, seq 2 ACTIVE);
  - "1 of 5 components weighed" is the UI's wording (bolt 009 draws it from the states).
- ✅ **AC2, seq 4 while an earlier one is active → `409 OUT_OF_SEQUENCE`; the order is enforced server-side:** API tests for confirm, re-tare, quit and verify; Step 23 log.
- ✅ **AC3, quit discards the weight, logs ABANDON, the batch stays WEIGHING, confirmed components are kept:** API test (checks the queue status, and that no record exists for the quit component).
- ✅ **AC4, reselecting resumes at Yellow RGB:** API test (`isResume`, `activeSeq: 3`, tared).

**Workbook**
- ✅ **Step 23, progression:** `evidence/STEP-23-progression-log.txt`. All five components in order on the built server, with:
  - a `409` out-of-sequence attempt;
  - a `422` refused confirm on Red RB at 389.0 g, before 385.8 g is accepted;
  - five records read back from the database;
  - `activeSeq: null` at the end;
  - a double-tap `409`.
- ✅ **Step 25, confirmation:** `evidence/STEP-25-transaction.json`.
- ⏳ **`STEP-25-confirmation.png` and `STEP-23-five-component-demo.mp4`:** they need the Weigh screen keys, so they come with bolt 011 (design, Testing Approach).

### Issues Found

1. **Still open from Implement: the automatic tare after a confirm runs with the confirmed material on the scale.**
   - When the next component uses the same scale, the operator must remove the full container and re-tare (F2).
   - The Step 23 evidence does exactly that (three RETARE events).
   - Without it, Soda Ash would read out of range on the 32 kg scale.
   - Not changed; it needs your decision (options a-c in the implementation walkthrough).
2. **The durability test is slow:** about 30-55 s, most of it `nest build`.
   - It now runs in every `npm run check`.
   - The first run timed out once while waiting for a cold start. The wait is now 45 s and fails fast if the child exits; three later runs passed.
3. **`WeighingRecordRepository.findBySession` is not called yet** (83% lines in that file). It is in the design for the ticket and history (bolts 013/014), which will test it.
4. **`migrate reset` on the dev database is refused when an agent runs it.** Prisma asks for the user's explicit consent. The evidence was therefore captured on the disposable test database with the built server, not on the dev server. The dev database still holds the smoke-test session from Implement.
5. **Branch coverage of the controller and DTOs (77% and 50%)** comes from TypeScript decorator metadata (the same pattern as bolt 007's files), not from untested routes. Every route is called by the API tests.

### Recommendations

- **Bolt 011:**
  - decide the tare question (Issue 1) before building the Weigh screen keys;
  - handle the live view's `activeSeq: null` state;
  - capture `STEP-25-confirmation.png` and the Step 23 video.
- **Durability test:** if it slows `npm run check` too much, move it behind a separate `test:process` script and run it in CI only.
- **Dev database:** run `npm run db:reset` yourself before the bolt 011 demo, for a clean B-24187.
