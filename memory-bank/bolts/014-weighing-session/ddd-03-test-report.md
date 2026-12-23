---
stage: test
bolt: 014-weighing-session
created: 2026-12-23T05:00:50Z
---

## Test Report: weighing-session (bolt 014)

### Summary

- **Server tests:** 711/711 pass in 47 suites (30 more than bolt 013's 681).
- **Client tests:** 229/229 pass (unchanged). The full gate `npm run check` passes.
- **Process tests:** `npm run test:process` passes 3/3. New in this stage: a write-back **PENDING at a hard kill** is still PENDING after a restart, and a Retry then gives CONFIRMED with the same key and one posting.
- **Coverage** (`npm run test:cov`), server: 99.41 % statements, 87.87 % branches, 99.34 % functions, 99.64 % lines.
  - **Weighing domain:** 100 % on all four measures (`completion-policy.ts` included).
  - **Weighing application layer:** 99.79 % statements, 100 % lines.
  - **Weighing infrastructure:** 96.34 % statements, 97.82 % lines.
- **One defect found and fixed in this stage:** the audit trail's order of events written in one transaction (Issues Found, 1).
- **Evidence (Workbook Step 26):**
  - `evidence/STEP-26-request.png`: the **real** request WeighingMS sent, captured by a recording proxy between WeighingMS and the Dummy OrgaTEX. It shows the Idempotency-Key and the 5-line body.
  - `STEP-26-response.png`: the `200 OK` receipt, the write-back CONFIRMED, and the completion summary.
  - `STEP-26-data.png`: the one stored posting, the batch WEIGHED, the session row, and the last audit events.
  - `STEP-26-writeback.json`: all raw data.

  The run used the prototype's actuals, so the total is **35 322 100 mg** (35.322 kg). `STEP-26-ui.png` comes with bolt 016.

### Test Files

- [x] `domain/completion-policy.spec.ts` (9):
  - the completion rule and count;
  - the prototype actuals → 35 322 100 mg, and elapsed time;
  - an OVERRIDDEN record → NO;
  - the consumption body: the contract, seq order, deterministic, unit fallback;
  - write-back transitions: new PENDING, failure keeps the code, success → CONFIRMED, CONFIRMED never left;
  - SESSION_COMPLETED.
- [x] `application/completion.service.spec.ts` (5):
  - an unexpected gateway error → `ORGATEX_UNAVAILABLE`;
  - a business refusal keeps its code;
  - a lost Retry race returns the stored state;
  - a lost explicit-complete race returns the winner's completion without an attempt;
  - an unknown session.
- [x] `test/weighing-completion.api.spec.ts` (11, real database and Dummy OrgaTEX), listed under Acceptance Criteria below.
- [x] `test/insert-only.db.spec.ts` (+5): the completion CHECK.
- [x] `test/confirm-durability.process.spec.ts` (+1, this stage): restart while PENDING, then Retry.
- [x] Updated in Implement:
  - fixtures;
  - bolt 010's Step 23 test (the batch now completes; the live view is `409` afterwards);
  - `setSessionStatus` and the ADR-002 DB test (COMPLETE sessions carry their completion);
  - bolt 002's fault-switch test (`lateResponseMs`).
- [x] Updated in this stage: `listAuditEvents` (test helper) orders by time, then insertion order.

### Acceptance Criteria Validation

**Story 010: complete the batch**
- ✅ **AC1, the 5th confirmation makes the session COMPLETE with `completedAt`, and triggers the write-back:** API test (the last confirm answers `completion`, and the session is COMPLETE); evidence.
- ✅ **AC2, the prototype's actuals → total 35.322 kg (35 322 100 mg):** domain test; evidence (`totalDispensedMg` 35 322 100).
- ✅ **AC3, fewer than 5 confirmed → `409 BATCH_INCOMPLETE`, nothing changes:** API test (details `confirmed` 4 of 5; still ACTIVE).
- ✅ **AC4, any OVERRIDDEN record → "All within tolerance: NO":** domain and API tests (override on the last component).
- ✅ **AC5, the summary includes components weighed, elapsed, operator, and write-back status and time:** API test and evidence (`componentsWeighed`, `componentCount`, `elapsedMs`, operator, `writeBack.status` and `confirmedAt`).
- ✅ **Edge case, completion requested twice → the same summary:** API test (identical answers, one posting).

**Story 011: write-back with Retry**
- ✅ **AC1, exactly one `POST /api/batches/B-24187/consumption`:** 5 lines, plus session, operator, `completedAt` and a stable Idempotency-Key, answered `200`. The write-back is CONFIRMED with the server time, and the batch WEIGHED. Shown by the API test and the evidence: the recording proxy saw exactly one exchange.
- ✅ **AC2, OrgaTEX unavailable → complete locally, PENDING, failure logged with detail (IR-09):** API test; the log line carries batch, attempt, key, code and message.
- ✅ **AC3, PENDING, restored, Retry → the same key, one posting, CONFIRMED:** API test; process test (after a restart).
- ✅ **AC4, an ambiguous failure (stored, then a timeout) → Retry gets the original receipt, one posting:** API test with the training late-response fault.
- ✅ **AC5, a WRITE_BACK audit event for every attempt:** API test (three events: FAILED, FAILED, CONFIRMED).
- ✅ **Edge case, restart while PENDING → still PENDING; Retry works:** process test.

**Story 012: history and audit**
- ✅ **AC1, records by batch with target, actual, tolerance snapshot, operator, scale, lot, container, tare, time, result, and supervisor and reason when OVERRIDDEN:** API test (exact record); `{ items: [] }` for a batch never weighed.
- ✅ **AC2, audit events with operator and time:** API test.
  - RETARE, COMPONENT_CONFIRMED, SESSION_COMPLETED and WRITE_BACK are covered here; OVERSHOOT and OVERRIDE are covered by bolt 012's tests.
  - TICKET arrives with bolt 015.
  - Order is chronological, with ties in written order.
- ✅ **AC3, no modification possible:** no route updates or deletes; ADR-004's trigger (bolt 010 DB tests).

**Bolt expected outcome**
- ✅ **Completing B-24187 → exactly one consumption post → `200`; batch WEIGHED; total 35.322 kg:** evidence.
- ✅ **OrgaTEX fault → PENDING; Retry after restore → CONFIRMED, still one posting:** API test.
- ✅ **The history endpoint returns full traceability (WB-25/26):** API test and evidence.

**Workbook Step 26:** ✅ `STEP-26-request.png`, `STEP-26-response.png`, `STEP-26-data.png`. ⏳ `STEP-26-ui.png` comes with bolt 016.

### Issues Found

1. **Fixed: audit events written in one transaction could come out of order.**
   - The first evidence capture showed SESSION_COMPLETED before COMPONENT_CONFIRMED, although the record's event was written first.
   - Events in one transaction share their `at`, and the tie-breaker was the random event id. The Implement test passed by luck.
   - **Fix:** a new migration (`20261223…_weighingms_audit_order`) adds `recorded_order`, an auto-incrementing insertion order, to `audit_event`. The trail is ordered by time, then insertion order. Adding a column fires no row trigger, so ADR-004's guard is not involved.
   - A test asserts the order. The evidence was recaptured, and three runs in a row agree.
2. **Earlier Implement deviations still stand:**
   - two migrations in this bolt (now three with Issue 1);
   - the CHECK added `NOT VALID`;
   - the CHECK enforces COMPLETE ⇔ all three of completion time, key and write-back status, not every partial state.
3. **Branch coverage** of the controllers and DTOs (76-77 %, 50 %) comes from decorator metadata, as in bolts 007-013.

### Recommendations

- **Bolt 016 (done view):**
  - the summary;
  - "Written to OrgaTEX · CONFIRMED hh:mm:ss" from `writeBack.confirmedAt`, or PENDING with a Retry key (`POST …/write-back`);
  - use the confirm answer's `completion` to avoid a second call;
  - capture `STEP-26-ui.png`.
- **Bolt 015 (ticket):** read the summary and the records by batch; write TICKET audit events (they will sort correctly with `recorded_order`).
