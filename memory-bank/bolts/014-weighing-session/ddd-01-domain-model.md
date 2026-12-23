---
unit: 004-weighing-session
bolt: 014-weighing-session
stage: model
status: complete
updated: 2026-12-22T17:44:24Z
---

# Static Model - Weighing Session (bolt 014 slice)

Scope:
- story 010: complete the batch;
- story 011: write consumption back to OrgaTEX with Retry;
- story 012: batch weighing history and audit.

It **extends** the WeighingSession aggregate of bolts 007, 010 and 012:
- **ADR-003:** recipe snapshot;
- **ADR-004:** insert-only records and events;
- **ADR-005:** overrides.

It uses the **OrgaTEX consumption contract** that bolt 002 built behind `ORGATEX_GATEWAY`:
- `postConsumption(batchId, idempotencyKey, body)`, which answers a receipt `{ postingId, batchId, receivedAt }`;
- a replay with the same key and body returns the original receipt;
- the same key with a different body gives `409 IDEMPOTENCY_CONFLICT`;
- success marks the batch WEIGHED in OrgaTEX.

Sources:
- **Stories:** 004/010, 004/011, 004/012.
- **Requirements:** FR-16, FR-17, FR-19, FR-20 AC5; D-12, D-13; NFR-5, NFR-7; IR-05, IR-08, IR-09; BR-11, BR-13, BR-14, BR-19; A-02, A-09.
- **Workbook Steps 25 and 26.**
- **Documents only:** bolt 002's plan and walkthrough, and the earlier models. No source code was read in this stage.

## Bounded Context

Unchanged: **Weighing Session**. This bolt adds the end of a session's life:
- **completion**;
- the **write-back** of its consumption;
- read access to its **history**.

| Context | Relationship | New in this bolt |
|---------|--------------|------------------|
| OrgaTEX (unit 001), via `ORGATEX_GATEWAY` | Upstream, **customer-supplier** | `postConsumption` with the session's Idempotency-Key. The payload is a **training contract** (FR-17 AC5, A-02). |
| Ticket printing (unit 005, bolt 015) | Downstream | Reads the completion summary and the records; writes TICKET audit events |
| Station UI (unit 006, bolt 016) | Downstream | The done view: summary, "Written to OrgaTEX · CONFIRMED hh:mm:ss" or PENDING + Retry |
| Lab/QA, supervisors | Downstream, read-only | Records and audit trail through the API (no screen in this release) |

## Domain Entities

| Entity | Properties | Business Rules |
|--------|------------|----------------|
| **WeighingSession** (aggregate root, extended) | Gains `completedAt` (already a column, now set) and `writeBack`. `status` becomes COMPLETE. | A session **completes only when every component is CONFIRMED** (FR-16). Completion is **local and durable before any write-back attempt** (D-13). A COMPLETE session accepts no more component commands (bolt 010's SESSION_NOT_ACTIVE) and is never re-opened. |
| **WriteBack** (entity inside the aggregate, new) | `idempotencyKey` (UUID), `status` (PENDING / CONFIRMED), `attempts`, `lastAttemptAt`, `lastErrorCode`, `postingId`, `confirmedAt` | **One key per session**: generated at completion, persisted with it, reused for every attempt (NFR-5, IR-08). CONFIRMED is reached once and never left. While PENDING, a Retry sends the **same key and the same body**. |
| **WeighingRecord** (bolts 010/012, unchanged) | - | The write-back body and the summary are built **only from the records**, never from mutable state, so every attempt sends the identical body. |
| **AuditEvent** (extended) | new types **SESSION_COMPLETED** and **WRITE_BACK** | One WRITE_BACK event per attempt, with the attempt number and outcome (story 011 AC5). TICKET arrives with bolt 015. |

## Value Objects

| Value Object | Properties | Constraints |
|--------------|------------|-------------|
| **CompletionSummary** | `componentsWeighed` (n), `componentCount` (total), `allWithinTolerance` (boolean), `totalDispensedMg`, `startedAt`, `completedAt`, `elapsedMs`, operator, `writeBack { status, confirmedAt }` | `totalDispensedMg` = the sum of the records' `actualMg` (integer mg, NFR-6). The prototype's actuals 1 241 500 + 385 400 + 94 200 + 23 980 000 + 9 621 000 = **35 322 100 mg**, shown as "35.322 kg" by the UI (3 dp). `allWithinTolerance` is false if any record is OVERRIDDEN (FR-16 AC4, BR-13). Elapsed = session start → completion. |
| **ConsumptionPosting** (the outgoing body) | `sessionId`, `operator`, `completedAt`, `lines[]`: `seq`, `dyestuffCode`, `lotNo`, `targetMg`, `actualMg`, `uom`, `scaleId`, `result` (IN_TOLERANCE / OVERRIDDEN) | Exactly the bolt 002 contract. One line per record, in seq order. **Deterministic**: the same session always gives the same body, so a Retry is a true replay and never a conflict. |
| **WriteBackOutcome** | CONFIRMED (with `postingId`, `receivedAt`) or FAILED (with `errorCode`) | ORGATEX_UNAVAILABLE (network, timeout, 5xx) is the expected failure. A business refusal (`409 IDEMPOTENCY_CONFLICT`, `BATCH_ALREADY_WEIGHED`, `BATCH_NOT_RELEASED`, `404`) is also FAILED, with its code kept for diagnosis (IR-09). |
| **BatchHistory** | `items`: the batch's records with all snapshots (target, actual, tolerance limits, operator, scale, lot, container, tare, time, result, supervisor and reason when OVERRIDDEN) | Read-only; `{ items: [] }` for a batch never weighed (story 012 edge case). |
| **AuditTrail** | `items`: the session's events, oldest first, each with type, operator, time and payload | Read-only (NFR-7, ADR-004). Supervisor-related events carry the supervisor in the payload. |

### Command rules

**Complete** (story 010):
- **Automatic:** confirming or overriding the **last** component completes the session in the **same transaction** as that record. The status becomes COMPLETE, `completedAt` is the confirmation time, the write-back is created PENDING with a new key, and SESSION_COMPLETED is written. The write-back attempt follows **after the commit** (decision 2).
- **Explicit** (`complete`, for a session whose components are all CONFIRMED but which is not yet COMPLETE, e.g. sessions confirmed before this bolt):
  - not all confirmed → `409 BATCH_INCOMPLETE`, nothing changes (FR-16 AC3);
  - already COMPLETE → the same summary, nothing written (idempotent, story 010 edge case);
  - otherwise complete as above.

**Write back** (story 011):
1. After a completion commits, and on every **Retry**, while `writeBack.status` is PENDING:
   - attempt n + 1: `ORGATEX_GATEWAY.postConsumption(batchId, key, body)`;
   - in **one transaction**: update the write-back (attempts, lastAttemptAt; on success CONFIRMED with `postingId` and `confirmedAt` = the receipt's `receivedAt`, "the server time"; on failure `lastErrorCode`) and write **WRITE_BACK** with `{ attempt, outcome, postingId | errorCode }`.
2. **Retry on a CONFIRMED write-back:** no call and nothing written; the same state is returned (idempotent).
3. **No background retry** in this release (D-13, story 011 technical note); Retry is manual.
4. **Restart while PENDING:** the state is in the database, so Retry after a restart sends the same key (story 011 edge case).
5. **Ambiguous failure** (OrgaTEX stored the posting, but the answer was lost): the write-back stays PENDING, and the next Retry sends the same key and body. The dummy returns the **original receipt**, so there is still one posting (story 011 AC4, NFR-5).

**History** (story 012):
- records by batch, across the batch's sessions (normally one);
- audit trail by session.

There are no write operations: no endpoint updates or deletes, and the database refuses it (ADR-004).

## Aggregates

| Aggregate Root | Members | Invariants (new) |
|----------------|---------|------------------|
| **WeighingSession** | components, the WriteBack | 14. COMPLETE ⇔ every component CONFIRMED (one record each), and `completedAt` set. 15. A COMPLETE session has exactly one WriteBack with one idempotency key, created in the completing transaction. 16. `writeBack.status` moves only PENDING → CONFIRMED. 17. Every write-back attempt sends the same key and body. |

## Domain Events

| Event | Trigger | Payload |
|-------|---------|---------|
| **SessionCompleted** (SESSION_COMPLETED) | The last confirmation/override, or an explicit complete | totalDispensedMg, componentCount, allWithinTolerance, idempotencyKey, operatorId, at |
| **WriteBackAttempted** (WRITE_BACK) | Every attempt (automatic or Retry) | attempt, outcome (CONFIRMED / FAILED), postingId or errorCode, operatorId, at |

## Domain Services

| Service | Operations | Dependencies |
|---------|------------|--------------|
| **CompletionPolicy** (pure, new) | `canComplete(components)`; `summary(session, records)`; `consumptionBody(session, records, operator)` | none |
| **WriteBackService** (application, new) | `attempt(session)` (after completion, and on Retry) | `ORGATEX_GATEWAY.postConsumption`, SessionRepository |
| **ComponentCommands** (extended) | `confirm` / `override` complete the session when the last component is confirmed, then call `WriteBackService.attempt` after the commit (and after the tare) | as before |
| **HistoryQueries** (application, new) | `recordsForBatch(batchId)`, `auditTrail(sessionId)` | WeighingRecordRepository, AuditEventRepository |

## Repository Interfaces

| Repository | Methods (new) |
|------------|---------------|
| **WeighingSessionRepository** | `save(...)` also saves completion and the write-back state; `saveWriteBackAttempt(sessionId, writeBack, event)` in one transaction, conditional on the write-back still being PENDING (two Retries can't both update it) |
| **WeighingRecordRepository** | `findBySession` (bolt 010, now used), `findByBatch(batchId)` |
| **AuditEventRepository** | `listBySession(sessionId)` (read only) |

## Ubiquitous Language

| Term | Definition |
|------|------------|
| Batch completion | The session becoming COMPLETE when its last component is confirmed: local and durable, before OrgaTEX is told |
| Write-back | Posting the batch's actual consumption to OrgaTEX with the session's Idempotency-Key |
| PENDING / CONFIRMED | Write-back not (yet) accepted by OrgaTEX / accepted, with OrgaTEX's receipt time |
| Retry | The operator asking for the write-back again; same key, same body |
| Total dispensed | The sum of the confirmed actual weights, in mg (shown in kg, 3 dp) |
| All within tolerance | YES when no record is OVERRIDDEN |
| Weighing history | A batch's records with all their snapshots |
| Audit trail | A session's insert-only events: who did what, and when |

## Workbook mapping

- **Step 26 (OrgaTEX write-back):**
  - 5/5 → Complete Batch → `POST /api/batches/B-24187/consumption` → `200 OK`;
  - the stored consumption record is readable through `GET /api/_sim/orgatex/postings` (bolt 002).
  - **Evidence:** `STEP-26-request.png`, `-response.png` and `-data.png` (Test stage of this bolt); `STEP-26-ui.png` ("Written to OrgaTEX CONFIRMED") with bolt 016.
- **Step 25 (records via API):** the batch's weighing records endpoint.

## Decisions for this model (for review at this checkpoint)

1. **Completion is part of the last confirmation's transaction.** The record, CONFIRMED, COMPLETE, the new write-back (PENDING, new key) and SESSION_COMPLETED commit together. So a session can never be "all confirmed but not complete" after this bolt, and the key exists before the first attempt (story 011 technical note). The explicit `complete` command remains for the `409` rule, for idempotent calls, and for sessions confirmed before this bolt.
2. **The first write-back attempt runs right after the commit, in the same request,** like the tare on activation. The confirm or override answer then carries the outcome: CONFIRMED, or PENDING with the error code. There is no background job (D-13: manual Retry). A slow OrgaTEX delays that one answer by at most the gateway timeout (2 s).
3. **One Idempotency-Key per session,** a UUID generated at completion. Every attempt reuses it, so OrgaTEX stores at most one posting per session (NFR-5).
4. **The body is built only from the immutable records.** Every retry is byte-for-byte the same request, so OrgaTEX replays instead of answering `409 IDEMPOTENCY_CONFLICT`.
5. **Write-back status is PENDING or CONFIRMED only,** plus `attempts`, `lastErrorCode` and the receipt. PENDING covers both "not yet tried" (an instant) and "failed". A business refusal from OrgaTEX also stays PENDING with its code, so a supervisor can investigate; Retry stays available.
6. **`confirmedAt` is OrgaTEX's `receivedAt`,** the "server-confirmed time" FR-17 AC4 asks for, not WeighingMS's clock.
7. **Two new audit types:** SESSION_COMPLETED and WRITE_BACK (one per attempt). Every event, old and new, already carries operator and time; supervisor events carry the supervisor (story 012 AC2).
8. **History is two reads:** records **by batch** (Workbook Step 25 "records via API"; story 012 AC1) and the audit trail **by session** (story 012 AC2). Both are read-only, with no paging in this release (one batch = 5 records, a few dozen events).
9. **Story 011 AC4, the ambiguous timeout:** the model's answer is "same key and body on Retry → original receipt". **Showing it needs a way to make the dummy store a posting and then not answer in time.** The dummy has only the "unavailable" fault (bolt 002). How to test it is a **design question** for the next stage (e.g. a training "slow response" fault on the Dummy OrgaTEX, or a test that posts the same key first).
10. **While the write-back is PENDING,** OrgaTEX still shows the batch as WEIGHING, because only a successful consumption sets WEIGHED. Selecting it again on V1 is refused locally (`409 BATCH_ALREADY_WEIGHED`, from bolt 007's start rule); Retry belongs to the done view (bolt 016). This is noted for bolt 016, which must show the PENDING state and Retry.
