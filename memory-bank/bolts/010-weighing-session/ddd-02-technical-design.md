---
unit: 004-weighing-session
bolt: 010-weighing-session
stage: design
status: complete
updated: 2026-11-11T13:05:00Z
---

# Technical Design - Weighing Session (bolt 010 slice)

This design turns the approved domain model (`ddd-01-domain-model.md`, decisions 1-9) into endpoints, tables, configuration and module changes for stories 004 (re-tare), 005 (verify scan), 006 (confirm) and 007 (progress and quit).

It **extends** bolt 007's design and its ADRs:
- ADR-001: the live view reports an offline scale as a state;
- ADR-002: one open session per batch;
- ADR-003: the recipe is copied into the session at start.

It follows the standards in `memory-bank/standards/` (api-conventions, data-stack, coding-standards). No source code was read in this stage.

## Architecture Pattern

Unchanged: a **modular monolith with light hexagonal layering** inside `server/src/modules/weighing/`:
- `domain/` holds pure rules with no NestJS or Prisma imports, so it can reach 100% branch coverage;
- `application/` holds the use cases, which reach devices only through `SCALE_GATEWAY`;
- `infrastructure/` holds the Prisma repositories;
- controllers stay thin.

All four commands follow one shape:

```text
load session (DB) → sequence check (domain) → device call if needed (gateway, outside any transaction)
→ domain decision → one DB transaction (state + record + audit) → post-commit device side effect (tare) → answer
```

A scale call is **never** made inside a database transaction. A slow scale would otherwise hold locks, and a tare cannot be rolled back anyway (model decision 1).

## Layer Structure

```text
┌──────────────────────────────────────────────────────────────────────────┐
│ Presentation  weighing.controller.ts   + 4 command routes                 │
│               dto/component-command.dto.ts (seq param, verify body)       │
├──────────────────────────────────────────────────────────────────────────┤
│ Application   component-commands.service.ts  NEW  retare · verifyScan ·   │
│                                               confirm · quit              │
│               session.service.ts        + tare after start / resume       │
│               live-evaluation.service.ts + identity, activeSeq null       │
│               identity.config.ts   NEW  REQUIRE_DYESTUFF_SCAN             │
├──────────────────────────────────────────────────────────────────────────┤
│ Domain        component-command-policy.ts NEW  sequence + identity checks,│
│                                               scan outcome                │
│               weighing-session.ts   + confirm / abandon / markVerification│
│                                       → events, record draft, next seq    │
│               weight-evaluation.ts  + identity in canConfirm / blockedBy  │
│               weighing-record.ts    NEW  record type + snapshot builder   │
├──────────────────────────────────────────────────────────────────────────┤
│ Infrastructure session.repository.ts  + save(session, events, record?)    │
│               weighing-record.repository.ts NEW  read only                │
│               audit-event.repository.ts (unchanged, insert-only)          │
│   ↓ ports: SCALE_GATEWAY (readWeight, tare, listScales),                  │
│            StationBatchService (queue read for "is this a batch id?")     │
└──────────────────────────────────────────────────────────────────────────┘
```

The bolt 007 architecture test still applies:
- the weighing module imports no `dummy-*` module and no adapter;
- `domain/` imports nothing from NestJS or Prisma.

## API Design

New routes go under the existing session resource. Actions are sub-resources (api-conventions). The component is addressed by its `seq`, so every command says which component it means, and a stale or out-of-order request is refused (model decision 9).

| Endpoint | Method | Request | Success | Errors |
|----------|--------|---------|---------|--------|
| `/api/station/sessions/{sessionId}/components/{seq}/retare` | POST | - | `200 { seq, scaleId, reading: { weightMg, stable, at } }` (net 0 after tare) | 404 SESSION_NOT_FOUND / COMPONENT_NOT_FOUND · 409 SESSION_NOT_ACTIVE / ALREADY_CONFIRMED / OUT_OF_SEQUENCE · 503 SCALE_UNAVAILABLE |
| `/api/station/sessions/{sessionId}/components/{seq}/verify` | POST | `{ code }` | `200 { outcome: VERIFIED\|MISMATCH\|NOT_A_DYESTUFF_CODE, scannedCode, expectedCode, verification }` | 404 · 409 (sequence) · 400 VALIDATION_FAILED |
| `/api/station/sessions/{sessionId}/components/{seq}/confirm` | POST | - (no body: the server reads the scale, T-05) | `201 { record: WeighingRecord, session: SessionView, nextTare: TareOutcome \| null }` | 404 · 409 SESSION_NOT_ACTIVE / ALREADY_CONFIRMED / OUT_OF_SEQUENCE / CONTAINER_MISSING / IDENTITY_NOT_VERIFIED · 422 OUT_OF_TOLERANCE / OUT_OF_RANGE · 503 SCALE_UNAVAILABLE |
| `/api/station/sessions/{sessionId}/components/{seq}/quit` | POST | - | `200 { seq, discardedMg: int \| null, session: SessionView }` | 404 · 409 (sequence) |
| `/api/station/sessions` (bolt 007) | POST | unchanged | unchanged, plus `tare: TareOutcome` for the component that became active | unchanged |
| `/api/station/sessions/{sessionId}` (bolt 007) | GET | - | SessionView, extended (below) | unchanged |
| `/api/station/sessions/{sessionId}/live` (bolt 007) | GET | - | LiveView, extended (below) | unchanged |

**Status choices:**
- Confirm creates a resource (the record), so it answers **`201`**.
- A MISMATCH scan is a valid answer to the question "is this the right dyestuff?", so it is a **`200`** with outcome MISMATCH, not an error. Only the confirm that follows is refused (`409 IDENTITY_NOT_VERIFIED`).
- NOT_A_DYESTUFF_CODE is also a `200`, with no state change (story 005 edge case).

**WeighingRecord** (confirm answer; this is also the core of `STEP-25-transaction.json`):

```text
{ recordId, sessionId, batchId, seq, dyestuffCode, name, lotNo, containerId, tareMg,
  scaleId, actualMg, targetMg, tolMinMg, tolMaxMg, result: IN_TOLERANCE,
  stable, operator: { operatorId, name, shift }, confirmedAt }
```

**TareOutcome:** `{ seq, scaleId, ok: true }` or `{ seq, scaleId, ok: false, errorCode }` (model decision 1). It is null when no component became active (the last one was confirmed).

**SessionView**, extended per component:

```text
components: [{ ...bolt 007 fields,
               colour: string | null,                        // model decision 8
               actualMg: int | null,                          // set when CONFIRMED ("✓ 1241.5")
               verification: { state: UNVERIFIED|VERIFIED|MISMATCH,
                               scannedCode: string | null, at: string | null } }]
activeSeq: int | null                                          // null when all CONFIRMED (model decision 6)
```

**LiveView**, extended:
- `evaluation.blockedBy` gains `IDENTITY_MISMATCH` and `IDENTITY_NOT_VERIFIED` (model decision 2);
- the LiveView gains `verification` (the active component's state), so the screen can draw the badge without a second call;
- when every component is CONFIRMED: `200 { sessionId, activeSeq: null, scale: null, reading: null, evaluation: null, verification: null }`.

**Command flows** (the domain decides; the service orchestrates):

1. **retare:**
   - load the session, then run the sequence check;
   - `SCALE_GATEWAY.tare(scaleId)`; if it fails → `503`, nothing written;
   - one transaction: a RETARE audit event;
   - answer with the reading returned by the tare.
2. **verify:**
   - load the session, then run the sequence check;
   - if the code is the session's own batch id or a batch in the station queue → NOT_A_DYESTUFF_CODE;
   - otherwise compare the code with the component's `dyestuffCode` (trimmed, exact match);
   - one transaction: update the component's verification and write SCAN_VERIFIED or SCAN_MISMATCH.
3. **confirm:**
   1. Load the session, then run the sequence, container and identity checks (`409`).
   2. `SCALE_GATEWAY.readWeight(scaleId)`. If unavailable → `503`, nothing written.
   3. `WeightEvaluator.evaluate` with the scale capacity. Out of range or not OK → one transaction writes CONFIRM_BLOCKED, then `422`.
   4. One transaction:
      - insert the `weighing_record`;
      - a conditional update of the component (`ACTIVE` → `CONFIRMED`, with `actual_mg` and `confirmed_at`);
      - the next component `PENDING` → `ACTIVE`;
      - COMPONENT_CONFIRMED;
      - commit.
   5. Post-commit: `SCALE_GATEWAY.tare` on the next component's scale → `nextTare`.
   6. `201`.
4. **quit:**
   - load the session, then run the sequence check;
   - best-effort `readWeight` for the log (any failure → `discardedMg: null`);
   - one transaction: reset the verification and write ABANDON;
   - `200`.
5. **start / resume (bolt 007 flow):** after the commit, `SCALE_GATEWAY.tare` on the active component's scale → `tare` in the answer.

## Data Persistence

One new migration in schema `weighingms`.

| Table | Change | Notes |
|-------|--------|-------|
| `session_component` | **Add** `colour` text null; `verification` enum `component_verification` (UNVERIFIED / VERIFIED / MISMATCH) not null default UNVERIFIED; `scanned_code` text null; `verified_at` timestamptz null; `actual_mg` int null; `confirmed_at` timestamptz null | Existing rows get UNVERIFIED and null colour (sessions started before this bolt; model decision 8). The colour is filled at session start from the station recipe line (ADR-003 extended). |
| `weighing_record` | **New**: `record_id` uuid PK; `session_id` uuid not null; `seq` int not null; `batch_id` text; `dyestuff_code`; `name`; `lot_no`; `container_id` text not null; `tare_mg` int not null; `scale_id`; `actual_mg` int; `target_mg` int; `tol_min_mg` int; `tol_max_mg` int; `result` enum `weighing_result` (IN_TOLERANCE); `stable` bool; `operator_id` text FK → operator; `confirmed_at` timestamptz | **UNIQUE (`session_id`, `seq`)**: one record per component; a racing second confirm fails here and is answered `409 ALREADY_CONFIRMED`. FK (`session_id`, `seq`) → `session_component`. `OVERRIDDEN` is added to the enum by bolt 012. |
| `audit_event` | No column change. New `type` values: RETARE, SCAN_VERIFIED, SCAN_MISMATCH, COMPONENT_CONFIRMED, CONFIRM_BLOCKED, ABANDON | `type` is text (bolt 007), so no migration is needed. The payload is jsonb with `seq` plus each event's fields (model, Domain Events). |
| **Insert-only guard** (new) | A `BEFORE UPDATE OR DELETE` trigger on `weighing_record` and on `audit_event` raises `insert-only table` | Written as raw SQL in the migration, like ADR-002's partial index. Insert-only is then a database guarantee, not only a repository convention (FR-13 AC5, NFR-7). → **ADR candidate.** |

**Consequences of the trigger:**
- The API tests' clean-up between tests uses **`TRUNCATE … CASCADE`**, which does not fire row triggers, instead of deleting rows.
- `npm run db:reset` drops and recreates the schema, so it is unaffected.
- The `ON DELETE CASCADE` from `weighing_session` (bolt 007, test clean-up only) would now be refused for sessions with records or events. That is intended: the application never deletes.

**Concurrency** (story 006, double tap):
- The component update is conditional (`WHERE session_id = … AND seq = … AND state = 'ACTIVE'`). If 0 rows are updated, the transaction is rolled back and answered `409 ALREADY_CONFIRMED`.
- The unique (`session_id`, `seq`) on `weighing_record` is the final guard.
- Quit and verify also update only an ACTIVE component, so a quit racing a confirm either happens first or gets `409 ALREADY_CONFIRMED`.

## Configuration

| Variable | Default | Use |
|----------|---------|-----|
| `REQUIRE_DYESTUFF_SCAN` | `false` | IdentityPolicy (D-09 "Should"; model decision 2). `true` means only a VERIFIED component can be confirmed. Parsed strictly at boot: `true` / `false` only, anything else stops the start with a clear message. |

`.env.example` gets the variable with a comment. Bolt 007's `SCALE_THRESHOLD_MG` and `STATION_STATUS_TIMEOUT_MS` are unchanged.

## Security Design

| Concern | Approach |
|---------|----------|
| Authentication / authorization | None (training build, tech-stack). The operator on every record and event is the session's current operator, set at start or resume (D-12). The client cannot name a different operator on a command. |
| Trust boundary (T-05) | Confirm takes **no weight from the client**. The server reads the scale and decides; a client that sends a stale "ok" changes nothing. |
| Input validation | `sessionId`: `ParseUUIDPipe`. `seq`: `ParseIntPipe`, ≥ 1. Verify `code`: non-empty string ≤ 64 characters after trimming, printable characters only. Bad input gets `400 VALIDATION_FAILED` before any DB access. |
| Immutability | No update or delete route exists for records or events, the repositories have no such methods, and the database trigger refuses both. |
| Secrets | None in this bolt. The supervisor PIN is bolt 012. |

## NFR Implementation

| Requirement | Design Approach |
|-------------|-----------------|
| **Durability (NFR-3)** | `201` is sent only after the confirm transaction has **committed** (Prisma `$transaction`; PostgreSQL default `synchronous_commit = on`). Test: the server runs in a **child process**; once confirm answers `201`, the process is killed hard; the record is then read directly from the DB. |
| **Resume (NFR-4)** | Unchanged mechanism: state lives in the DB. A quit leaves the component ACTIVE, so a resume lands on it (story 007 AC4). |
| **Fixed point (NFR-6)** | The record stores integer mg only; the limits are snapshots of `target ± tolerance` taken from the session component. |
| **Immutability (NFR-7)** | Insert-only tables enforced by the trigger; component state only moves forward (conditional updates). |
| **Performance** | Confirm = one DB read + one scale read + one short transaction + one tare call: well under a second on the dummy devices. The live view adds no query (verification is on the component row it already reads). |
| **Configurability (NFR-15)** | `REQUIRE_DYESTUFF_SCAN` from env. |

## Error Handling

All errors use `DomainError` and the global filter (`{ error: { code, message, details } }`).

| Situation | Code | HTTP | `details` |
|-----------|------|------|-----------|
| Unknown session | `SESSION_NOT_FOUND` (exists) | 404 | `{ sessionId }` |
| Unknown seq | `COMPONENT_NOT_FOUND` (new) | 404 | `{ sessionId, seq }` |
| Session COMPLETE | `SESSION_NOT_ACTIVE` (exists) | 409 | `{ sessionId, status }` |
| Seq already confirmed (double tap; re-tare after confirm) | `ALREADY_CONFIRMED` (new) | 409 | `{ seq, recordId }` |
| Seq not the active one | `OUT_OF_SEQUENCE` (new) | 409 | `{ seq, activeSeq }` |
| No container on the line | `CONTAINER_MISSING` (new as an error code; bolt 007 already uses it as a `blockedBy` value) | 409 | `{ seq }` |
| Wrong or missing scan | `IDENTITY_NOT_VERIFIED` (new) | 409 | `{ seq, expectedCode, verification }` |
| Weight outside the band | `OUT_OF_TOLERANCE` (in api-conventions) | 422 | `{ seq, weightMg, minMg, maxMg, zone }` |
| Negative or over-capacity reading (U-09) | `OUT_OF_RANGE` (new) | 422 | `{ seq, weightMg, capacityMg }` |
| Scale unavailable | `SCALE_UNAVAILABLE` (exists) | 503 | `{ scaleId }` |

**Logging** (coding-standards):
- **info:**
  - component confirmed: batch, seq, record id, actual mg;
  - re-tare, quit, scan verified;
  - scan mismatch: scanned code and expected code;
  - confirm blocked: reason and weight.
- **warn:** a post-commit tare that failed (scale and error code).

No request bodies are logged.

## External Dependencies

| Service | Purpose (new in this bolt) | Integration |
|---------|---------------------------|-------------|
| `SCALE_GATEWAY` → Dummy scales | `tare(scaleId)` for re-tare and tare on activation; `readWeight` at confirm and quit | Existing DI port and HTTP adapter (bolt 003); no new method |
| `StationBatchService` (unit 003) | Read the station queue to recognise a scanned **batch id** (story 005 edge case) | Existing in-process service. If the queue cannot be read (OrgaTEX down), only the session's own batch id is recognised, and the scan is still judged: verification never fails because OrgaTEX is down. |

## Testing Approach (detailed in the Test stage)

- **Domain**, 100% branches:
  - the sequence policy: SESSION_NOT_ACTIVE, COMPONENT_NOT_FOUND, ALREADY_CONFIRMED, OUT_OF_SEQUENCE, ok;
  - identity: each policy setting × each verification state;
  - scan outcomes: match, mismatch, batch id, trimming, last scan wins;
  - `confirm` builds the record snapshot (Yellow RGB 94 200 → limits 93 500 / 94 500, tare 214 000, C-12, lot 2026-0387) and moves the active seq 1 → 2 → … → 5 → null;
  - `abandon` keeps the state and resets verification;
  - evaluation with the new `blockedBy` order.
- **Application** (mocked ports):
  - each command's happy path and every refusal;
  - a 503 writes nothing;
  - a 422 writes CONFIRM_BLOCKED;
  - post-commit tare failure → `nextTare.ok: false` while the record stands;
  - quit with the scale offline → `discardedMg: null`.
- **API** (Supertest on the real database, devices driven by `/api/_sim`):
  - **Workbook Step 23:** all five components confirmed in order with `set-weight`, ending with `activeSeq: null`.
  - **Workbook Step 25:** Yellow RGB at 94 200 → `201` and every record field.
  - **Workbook Step 22 values through the API:** 93 400 and 94 600 → `422` with no record; 93 500, 94 000 and 94 500 → `201`.
  - **Refusals:** `409` out of sequence (confirm seq 4 while seq 2 is active); double tap → one record and `409`; re-tare after confirm → `409`; scale fault → `503` for confirm and re-tare, nothing written.
  - **Scans:** wrong scan → MISMATCH, then confirm `409`; right scan → VERIFIED.
  - **Quit, then reselect** → resume at the same seq.
  - **Insert-only:** UPDATE and DELETE are refused by the DB.
  - **Durability:** kill right after the `201` (NFR-3).
- **Evidence** (Test stage):
  - `evidence/STEP-25-transaction.json`: the confirm request, the `201` body, the `weighing_record` row read back from the DB, and the audit events of that confirmation;
  - a server-side Step 23 run log (five confirmations in order).
  - `STEP-25-confirmation.png` and `STEP-23-five-component-demo.mp4` need the Weigh screen keys, so they come with bolt 011.

## Decisions for this design (for review at this checkpoint)

1. **Routes are per component:** `POST /api/station/sessions/{sessionId}/components/{seq}/{retare|verify|confirm|quit}`. The seq in the path is what lets the server answer `OUT_OF_SEQUENCE` and `ALREADY_CONFIRMED` for stale, double or out-of-order taps.
2. **Confirm answers `201`** with the record, the updated session view and the outcome of the next component's tare. The UI then needs no second call to move on.
3. **Insert-only is enforced by the database,** with a `BEFORE UPDATE OR DELETE` trigger on `weighing_record` and `audit_event` written as raw SQL in the migration. Test clean-up switches to `TRUNCATE`. → **ADR candidate.**
4. **Double-tap safety without locks:** a conditional `ACTIVE → CONFIRMED` update plus a unique (`session_id`, `seq`) record. There is no `SELECT … FOR UPDATE`, because the database settles the race and the loser gets `409`.
5. **A MISMATCH scan is a `200` result, not an error.** Only the confirm is refused (`409 IDENTITY_NOT_VERIFIED`).
6. **"Is this a batch id?"** checks the session's own batch id and the station queue. If the queue cannot be read, only the own batch id counts, so scanning never depends on OrgaTEX being up.
7. **LiveView after the last confirm:** `200` with `activeSeq: null` and null `scale`, `reading`, `evaluation` and `verification`. Bolt 011's Weigh screen must handle it (until bolt 014 completes the batch).
8. **`REQUIRE_DYESTUFF_SCAN`** (default `false`) is the only new configuration value, parsed strictly at boot.
9. **The durability test runs the server in a child process** and kills it hard after the `201` (NFR-3). This is the first test of that kind in the project, so it gets its own Jest file and a longer timeout.
