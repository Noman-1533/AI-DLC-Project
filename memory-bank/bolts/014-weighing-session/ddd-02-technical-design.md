---
unit: 004-weighing-session
bolt: 014-weighing-session
stage: design
status: complete
updated: 2026-12-22T17:45:54Z
---

# Technical Design - Weighing Session (bolt 014 slice)

This design turns the approved domain model (`ddd-01-domain-model.md`, decisions 1-10) into endpoints, columns and module changes for:
- story 010: complete the batch;
- story 011: write-back with Retry;
- story 012: history and audit.

It extends the designs of bolts 007, 010 and 012 and follows ADR-001 to ADR-005, the standards, and bolt 002's OrgaTEX consumption contract. No source code was read in this stage.

## Architecture Pattern

Unchanged: a modular monolith with light hexagonal layering in `server/src/modules/weighing/`. OrgaTEX is reached only through `ORGATEX_GATEWAY` (`postConsumption`, bolt 002). The new flow follows bolt 010's shape:

```text
… last confirm / override: one transaction (record + CONFIRMED + COMPLETE + write-back PENDING
  + SESSION_COMPLETED)  →  post-commit: tare (if any)  →  post-commit: write-back attempt 1
  (gateway call outside any transaction  →  one transaction: write-back state + WRITE_BACK)
  →  answer
```

A gateway call is never made inside a database transaction.

## Layer Structure

```text
┌───────────────────────────────────────────────────────────────────────────────┐
│ Presentation  weighing.controller.ts  + complete, write-back (Retry), summary,  │
│                                         records by batch, audit by session      │
├───────────────────────────────────────────────────────────────────────────────┤
│ Application   write-back.service.ts   NEW  attempt(session): call + persist     │
│               history.service.ts      NEW  recordsForBatch, auditTrail          │
│               component-commands.service.ts + completion on the last confirm /  │
│                                         override, then the write-back attempt   │
│               session.service.ts      + complete(sessionId), summary(sessionId) │
├───────────────────────────────────────────────────────────────────────────────┤
│ Domain        completion-policy.ts    NEW  canComplete, summary, consumptionBody│
│               weighing-session.ts     + completeSession (state, write-back,     │
│                                         SESSION_COMPLETED), writeBackAttempted  │
├───────────────────────────────────────────────────────────────────────────────┤
│ Infrastructure session.repository.ts  + completion and write-back columns,      │
│                                         saveWriteBackAttempt (conditional)      │
│               weighing-record.repository.ts + findByBatch                       │
│               audit-event.repository.ts  NEW  listBySession (read only)         │
│ dummy-orgatex (training, bolt 002) + "late response" fault (decision 6)         │
└───────────────────────────────────────────────────────────────────────────────┘
```

## API Design

New station routes under `/api/station` (tag "Station: weighing"):

| Endpoint | Method | Success | Errors |
|----------|--------|---------|--------|
| `/sessions/{sessionId}/complete` | POST | `200 Completion`. Idempotent: an already COMPLETE session gets the same answer and nothing is written. | 404 SESSION_NOT_FOUND · **409 BATCH_INCOMPLETE** `{ sessionId, confirmed, componentCount }` |
| `/sessions/{sessionId}/write-back` | POST (Retry) | `200 WriteBackView`. PENDING → one attempt; CONFIRMED → no call. | 404 · **409 SESSION_NOT_COMPLETE** |
| `/sessions/{sessionId}/summary` | GET | `200 Completion` | 404 · 409 SESSION_NOT_COMPLETE |
| `/sessions/{sessionId}/audit` | GET | `200 { items: AuditEventView[] }`, oldest first | 404 |
| `/batches/{batchId}/records` | GET | `200 { items: WeighingRecordView[] }` (seq order, all sessions of the batch); `{ items: [] }` if none | - |

**Shapes:**

```text
Completion   = { sessionId, batchId, summary: CompletionSummary, writeBack: WriteBackView }
CompletionSummary = { componentsWeighed, componentCount, allWithinTolerance, totalDispensedMg,
                      startedAt, completedAt, elapsedMs, operator: { operatorId, name, shift } }
WriteBackView = { status: PENDING|CONFIRMED, idempotencyKey, attempts, lastAttemptAt,
                  lastErrorCode, postingId, confirmedAt }        // confirmedAt = OrgaTEX receivedAt
AuditEventView = { eventId, type, operatorId, at, payload }       // payload as stored (no PIN, ADR-004)
WeighingRecordView = the confirm answer's record (bolt 010/012): snapshots, operator,
                     supervisor + overrideReason when OVERRIDDEN, confirmedAt
```

**Extended answers:**
- The **confirm and override** answers (`201`) gain `completion: Completion | null`. It is set when that call completed the session, and carries the first attempt's outcome.
- **SessionView** gains `completedAt` and `writeBack` (both null until COMPLETE).

**Why these status codes:**
- `409 BATCH_INCOMPLETE` is FR-16 AC3.
- `409 SESSION_NOT_COMPLETE` is used for Retry or summary on a session that is not complete.
- A write-back **failure is not an HTTP error**: Retry answers `200` with status PENDING and `lastErrorCode` (D-13: the batch is complete; OrgaTEX being down is a state).

**Route placement:** the records route sits under `/api/station/batches/…` with the "Station: weighing" tag, so bolt 006's C-01 guard test (the "Station: batches" route list) is not touched.

## Data Persistence

One migration in schema `weighingms`.

| Table | Change | Notes |
|-------|--------|-------|
| `weighing_session` | **Add** `write_back_status` enum `write_back_status` (PENDING / CONFIRMED) null; `idempotency_key` uuid null **unique**; `write_back_attempts` int not null default 0; `write_back_last_attempt_at` timestamptz null; `write_back_last_error` text null; `write_back_posting_id` text null; `write_back_confirmed_at` timestamptz null | `completed_at` already exists (bolt 007). Raw-SQL **CHECK** `weighing_session_completion`: `(status = 'COMPLETE') = (completed_at IS NOT NULL AND idempotency_key IS NOT NULL AND write_back_status IS NOT NULL)`, and `write_back_status = 'CONFIRMED'` ⇒ `write_back_posting_id` and `write_back_confirmed_at` are not null (ADR-002 pattern, with a DB test). |
| `audit_event` | New `type` values SESSION_COMPLETED, WRITE_BACK | Text type, so no migration. Insert-only (ADR-004). |
| `weighing_record` | none | Read by batch: index on `batch_id` (new). |

The write-back state is mutable working state, so it lives on the session row. The **history of attempts** is the insert-only WRITE_BACK events.

**Concurrency:**
- **Completion** happens in the last confirm's transaction, which already holds bolt 010's conditional ACTIVE → CONFIRMED update; a second confirm loses with `409 ALREADY_CONFIRMED`.
- **The explicit `complete`** uses `UPDATE … SET status = 'COMPLETE' … WHERE status = 'ACTIVE'` and re-reads if 0 rows change.
- **Retry:** `saveWriteBackAttempt` updates `WHERE write_back_status = 'PENDING' AND write_back_attempts = n`. Two Retries at once may both call OrgaTEX with the same key and body, which is a safe replay. Only one attempt is recorded; the loser re-reads and returns the current state.

## Write-back call

- `ORGATEX_GATEWAY.postConsumption(batchId, idempotencyKey, body)`. The body is the bolt 002 contract, built by `CompletionPolicy.consumptionBody` from the records:
  - lines in seq order: `seq`, `dyestuffCode`, `lotNo`, `targetMg`, `actualMg`, `uom`, `scaleId`, `result`;
  - `sessionId`, `operator`, `completedAt` (ISO, from the session).
- **Outcome mapping:**
  - receipt → CONFIRMED (`postingId`, `confirmedAt` = `receivedAt`);
  - `DomainError` → FAILED with its code (`ORGATEX_UNAVAILABLE`, `IDEMPOTENCY_CONFLICT`, `BATCH_ALREADY_WEIGHED`, `BATCH_NOT_RELEASED`, `BATCH_NOT_FOUND`);
  - anything else → FAILED, `ORGATEX_UNAVAILABLE`.
- **Logging (IR-09):**
  - **info:** confirmed (batch, attempt, postingId);
  - **warn:** failed (batch, attempt, error code, and the gateway's message, e.g. timeout or HTTP status). The key is logged (not a secret); the body is not.

## Configuration

No new variable. `ORGATEX_TIMEOUT_MS` (default 2000, bolt 001) bounds the in-request attempt (model decision 2).

## Training simulation (Dummy OrgaTEX, bolt 002)

To show story 011 AC4 (an ambiguous failure) live and in tests, the dummy's training fault switch gains one option:
- **`POST /api/_sim/orgatex/fault` `{ "lateResponseMs": 3000 }`:** the consumption endpoint **stores the posting**, then waits that long before answering. The gateway times out (2 s) → `ORGATEX_UNAVAILABLE` → PENDING, although OrgaTEX has the posting.
- After `{ "lateResponseMs": 0 }`, Retry sends the same key and body, and the dummy replays the original receipt → CONFIRMED, still one posting.
- The switch is reset by `POST /api/_sim/reset`, and `GET …/fault` reports it.

This is the only change outside the weighing module (decision 6).

## Security Design

| Concern | Approach |
|---------|----------|
| Authorization | Training build: none. History and audit are read-only. |
| Immutability | No update or delete route for records or events; ADR-004 trigger. |
| Secrets | None new. Audit payloads already contain no PIN (bolt 012); the history endpoints return them as stored. |

## NFR Implementation

| Requirement | Design Approach |
|-------------|-----------------|
| NFR-3 durability | Completion commits with the last record, before the write-back (D-13). The process test is extended: kill after the completing `201` → COMPLETE and the key are in the DB; a fresh process → Retry → CONFIRMED. |
| NFR-5 idempotent write-back | One key per session plus an identical body; the dummy's unique (batch, key) plus the stored receipt. Tested: fault → PENDING → Retry → one posting; late response → Retry → one posting. |
| NFR-6 fixed point | Totals are integer mg; display only in the UI |
| NFR-7 | Insert-only events; the history routes are read-only |

## Error Handling

New codes in `ERROR_HTTP_STATUS`:

| Situation | Code | HTTP | `details` |
|-----------|------|------|-----------|
| Complete with unconfirmed components | `BATCH_INCOMPLETE` | 409 | `{ sessionId, confirmed, componentCount }` |
| Retry or summary on a session not COMPLETE | `SESSION_NOT_COMPLETE` | 409 | `{ sessionId, status }` |

## Testing Approach (detailed in the Test stage)

- **Domain:**
  - `canComplete`;
  - the summary: the prototype actuals → 35 322 100 mg; all within tolerance YES/NO with an OVERRIDDEN record; elapsed;
  - `consumptionBody`: deterministic, seq order, OVERRIDDEN result;
  - `completeSession` and the write-back transitions (PENDING → CONFIRMED only).
- **Application** (mocked gateway): success; each failure code; Retry on CONFIRMED makes no call; a lost race returns the current state.
- **API** (real dummy):
  - five confirms → COMPLETE, one posting, WEIGHED in the queue, CONFIRMED with the receipt time (**Step 26**);
  - complete with 4 → `409`; complete twice → the same summary;
  - fault on → PENDING, WRITE_BACK FAILED; Retry after restore → CONFIRMED, still one posting;
  - late response → PENDING; Retry → the original receipt, one posting (**AC4**);
  - an override → summary NO and line OVERRIDDEN;
  - records by batch with all fields; the audit trail with operator, time and supervisor; never weighed → `[]`.
- **Process:** kill while PENDING → restart → Retry → CONFIRMED (story 011 edge case).
- **DB:** the completion CHECK.
- **Evidence:**
  - `STEP-26-request.png`, `STEP-26-response.png`, `STEP-26-data.png`: the request (with Idempotency-Key and body), the `200` receipt, and the stored posting from `GET /api/_sim/orgatex/postings` plus the session row, rendered as images;
  - `STEP-26-ui.png` comes with bolt 016.

## Decisions for this design (for review at this checkpoint)

1. **Routes:**
   - `POST …/sessions/{id}/complete` (idempotent);
   - `POST …/sessions/{id}/write-back` (Retry);
   - `GET …/summary`, `GET …/audit`;
   - `GET /api/station/batches/{batchId}/records`.
2. **A failed write-back is not an HTTP error:** Retry answers `200` with PENDING and `lastErrorCode`. The batch is complete, and OrgaTEX being down is a state (D-13), as ADR-001 decided for an offline scale.
3. **The write-back state lives on the session row** (status, key, attempts, last error, receipt), guarded by a raw-SQL CHECK. The insert-only WRITE_BACK events are the attempt history.
4. **Two Retries at once both may call OrgaTEX** (a safe replay: same key and body). Only one attempt is recorded, by a conditional update on the attempt count. There is no lock across the gateway call.
5. **The confirm and override answers carry `completion`** when they completed the session, so the UI's done view needs no second call.
6. **A "late response" training fault on the Dummy OrgaTEX** (`lateResponseMs`): the only way to show story 011 AC4 (stored, then a timeout) live and in an API test. It extends bolt 002's training switch, is cleared by reset, and touches no WeighingMS code. → **ADR candidate.**
7. **Completion inside the last confirmation's transaction, and the first write-back attempt synchronously after the commit** (model decisions 1-2). A slow OrgaTEX delays that one answer by at most `ORGATEX_TIMEOUT_MS`. → **ADR candidate** (no background job, manual Retry).
8. **History: records by batch, audit by session,** read-only and without paging.
