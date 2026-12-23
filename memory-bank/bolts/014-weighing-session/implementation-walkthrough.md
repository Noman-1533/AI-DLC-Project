---
stage: implement
bolt: 014-weighing-session
created: 2026-12-22T19:24:58Z
---

## Implementation Walkthrough: weighing-session (bolt 014)

### Summary

Batch completion, the OrgaTEX write-back with Retry, and the batch history and audit trail are in place, built from the approved domain model, technical design and **ADR-006**:
- **Completion:** the last confirmation (or override) completes the batch in the same transaction, with a new Idempotency-Key and a PENDING write-back.
- **Write-back:** the first attempt runs right after the commit and posts the consumption to the Dummy OrgaTEX through `ORGATEX_GATEWAY`. A failure stays PENDING. Retry sends the same key and the same body, so there is never a second posting.
- **History:** the batch's records and the session's audit trail can be read through the API.

Results:
- `npm run check` is green: **711 server tests** (30 new) and 229 client tests.
- The new domain module (`completion-policy.ts`) is at 100 % on all measures.

### Structure Overview

- **Database:** write-back columns on the session, a raw-SQL CHECK, and an index on the record's batch.
- **Domain:** a completion policy (rules, summary, consumption body, write-back transitions).
- **Application:**
  - `CompletionService` (complete, summary, write-back attempt, Retry);
  - `HistoryService`;
  - the commands service completes on the last confirmation or override.
- **Routes:** five new station routes.
- **Training:** a late-response fault on the Dummy OrgaTEX.

### Completed Work

**Database**
- [x] Migration `20261222190250_weighingms_write_back`:
  - enum `write_back_status` (PENDING, CONFIRMED);
  - on `weighing_session`: `write_back_status`, `idempotency_key` (uuid, **unique**), `write_back_attempts`, `write_back_last_attempt_at`, `write_back_last_error`, `write_back_posting_id`, `write_back_confirmed_at`;
  - index `weighing_record(batch_id)`;
  - **raw-SQL CHECK `weighing_session_completion`:** COMPLETE ⇔ completion time + key + write-back status, and CONFIRMED ⇒ posting id + confirmation time.
- [x] `schema.prisma`: the new fields with comments, and enum `WriteBackStatus`.

**Domain**
- [x] `domain/completion-policy.ts` (new):
  - `canComplete`, `confirmedCount`;
  - `completionSummary`: total in mg, all-within-tolerance, elapsed;
  - `consumptionBody`: bolt 002's contract, one line per record in seq order, built from the records only;
  - `newWriteBack`, `writeBackAttempted`: PENDING → CONFIRMED only; the WRITE_BACK event;
  - `completedEvent`.
- [x] `domain/weighing-session.ts`: event types SESSION_COMPLETED and WRITE_BACK.

**Infrastructure**
- [x] `infrastructure/session.repository.ts`:
  - `StoredSession.writeBack`;
  - `save(…, record?, completion?)`: on the last confirmation, the session is completed in the same transaction (`WHERE status = 'ACTIVE'`, else `SessionChangedError`);
  - `complete(session, completion, event)`: conditional, for the explicit route;
  - `saveWriteBackAttempt(…)`: conditional on PENDING and the attempt count read (two Retries record one attempt);
  - `writeBack` mapping.
- [x] `infrastructure/weighing-record.repository.ts`: `findByBatch`, with the operator and supervisor.
- [x] `infrastructure/audit-event.repository.ts` (new): `listBySession`, read only.

**Application**
- [x] `application/completion.service.ts` (new):
  - `prepare`: the completion to commit with the last record;
  - `afterCommit`: the first attempt and the completion view;
  - `complete`: `409 BATCH_INCOMPLETE`; idempotent; lost race → the winner's state;
  - `retry`: PENDING → one attempt, CONFIRMED → no call;
  - `summary`.
  - **The attempt:** the body from the records, `postConsumption` with the session's key, and the outcome mapping. A `DomainError` keeps its code; anything else becomes `ORGATEX_UNAVAILABLE`.
  - **Logging:** the batch, attempt, key, code and gateway message are logged as a warning (IR-09); success at info.
- [x] `application/history.service.ts` (new):
  - `recordsForBatch`: every snapshot, operator, supervisor and reason;
  - `auditTrail`: oldest first; `404` for an unknown session.
- [x] `application/component-commands.service.ts`: confirm and override detect the last component, commit the completion with the record (SESSION_COMPLETED added to the events), run the first attempt after the commit (and after the tare), re-read the session, and answer with `completion`. A concurrent completion maps to `409 ALREADY_CONFIRMED`.
- [x] `application/session-view.ts`: `completedAt` and `writeBack`.

**Presentation**
- [x] `weighing.controller.ts`:
  - `POST …/sessions/{id}/complete` (200);
  - `POST …/sessions/{id}/write-back` (Retry, 200);
  - `GET …/sessions/{id}/summary`;
  - `GET …/sessions/{id}/audit`;
  - `GET /api/station/batches/{batchId}/records`.
- [x] `dto/weighing.dto.ts`: `WriteBackDto`, `CompletionDto` and its summary, `AuditTrailDto`, `HistoryRecordListDto`, `completion` on the confirm answer, `completedAt` and `writeBack` on the session view.
- [x] `shared/errors/domain-error.ts`: `BATCH_INCOMPLETE` 409, `SESSION_NOT_COMPLETE` 409.

**Training simulation (Dummy OrgaTEX)**
- [x] `OrgatexFaultState` gains `lateResponseMs`.
- [x] `POST /api/_sim/orgatex/fault` accepts `{ unavailable, lateResponseMs? }` (0-30 000), and `GET` reports both.
- [x] **The consumption endpoint stores the posting, then answers that late.** The reset sets it back to 0.

**Tests** (30 new)
- [x] `domain/completion-policy.spec.ts` (9):
  - completion rule and count;
  - the prototype actuals → **35 322 100 mg** and elapsed;
  - OVERRIDDEN → NO;
  - the body (contract, seq order, deterministic, unit fallback);
  - write-back transitions (PENDING, failure, success, CONFIRMED never left);
  - SESSION_COMPLETED.
- [x] `application/completion.service.spec.ts` (5): an unexpected gateway error; a business refusal keeps its code; a lost Retry race; a lost explicit-complete race; an unknown session.
- [x] `test/weighing-completion.api.spec.ts` (11, real database and dummy):
  - **Step 26:** the last confirm → one posting with 5 lines and the session's key, CONFIRMED with OrgaTEX's time, the queue shows WEIGHED, events in order;
  - `409 BATCH_INCOMPLETE`; complete twice → the same answer and one posting;
  - OrgaTEX down → PENDING, Retry while down → PENDING, restored → CONFIRMED, Retry on CONFIRMED does nothing, three WRITE_BACK events;
  - **AC4, late response:** stored, timed out, PENDING; Retry → the original receipt, one posting;
  - two Retries at once → one CONFIRMED attempt, one posting;
  - an override → summary NO, line OVERRIDDEN;
  - `409 SESSION_NOT_COMPLETE`; `404`;
  - the session row after completion;
  - records by batch (every field); never weighed → `[]`;
  - the audit trail (types, operator, time, order); `404`.
- [x] `test/insert-only.db.spec.ts` (+5): the completion CHECK refuses four inconsistent states and accepts COMPLETE → CONFIRMED with a receipt.
- [x] **Updated:**
  - fixtures (`writeBack: null`);
  - bolt 010's Step 23 test: the last confirm now completes the batch, and the live view of a COMPLETE session is `409`;
  - the unit test for the last component;
  - `setSessionStatus` and the ADR-002 DB test now give COMPLETE sessions their completion fields;
  - bolt 002's fault-switch test (`lateResponseMs` in the answer).

### Key Decisions

- **One `CompletionService`** holds completion, summary, the attempt and Retry. The design drew a separate "WriteBackService", but every operation needs the same summary and view code.
- **The confirm answer's session is re-read after the write-back attempt,** so `session.writeBack` and `completion.writeBack` agree.
- **The training late response is applied in the controller, after the service stored the posting,** so a replay while the switch is on is also answered late, as a slow OrgaTEX would.

### Deviations from Plan

1. **The migration was generated with `prisma migrate diff` and applied with `migrate deploy`.** `prisma migrate dev` stops for a confirmation (the new unique column) and refuses to run non-interactively. The SQL is Prisma's own, plus the hand-written CHECK.
2. **The CHECK is added `NOT VALID`.** New and changed rows are checked; rows from before this bolt are not, because test helpers could have marked sessions COMPLETE without the new fields. No application code could set COMPLETE before this bolt.
3. **The CHECK enforces COMPLETE ⇔ all three of** completion time, key and write-back status, and CONFIRMED ⇒ a receipt. It does **not** refuse an ACTIVE session holding only some of them; no code writes that. The DB test matches what it enforces.
4. **The live view of a COMPLETE session answers `409 SESSION_NOT_ACTIVE`** (bolt 007's rule). The "all confirmed, still ACTIVE" answer from bolt 010 is now only reachable for sessions confirmed before this bolt. Bolt 010's Step 23 test was updated.

### Findings for Review

1. **The client ignores the new `completion` field for now.** After the last confirm, V2 shows "All components weighed" as in bolt 011. The done view (summary, "Written to OrgaTEX · CONFIRMED hh:mm:ss", PENDING + Retry) is bolt 016.
2. **While a write-back is PENDING, OrgaTEX still lists the batch as WEIGHING.** Selecting it on V1 is refused (`409 BATCH_ALREADY_WEIGHED`), so Retry must live in the done view (bolt 016), as model decision 10 noted.

### Dependencies Added

None.

### Developer Notes

- **The migration is applied to the dev database;** the test database gets it through the test global setup.
- **The training fault:** `POST /api/_sim/orgatex/fault {"unavailable": false, "lateResponseMs": 3000}` shows the ambiguous case; reset clears it.
- **Planned for the Test stage:**
  - `npm run test:process`, extended: kill while PENDING, restart, Retry → CONFIRMED;
  - a coverage run;
  - `STEP-26-request.png`, `STEP-26-response.png` and `STEP-26-data.png`.
