---
unit: 004-weighing-session
bolt: 010-weighing-session
stage: model
status: complete
updated: 2026-11-11T12:20:00Z
---

# Static Model - Weighing Session (bolt 010 slice)

Scope of this bolt: stories 004 (tare and re-tare), 005 (verify dyestuff by scan), 006 (confirm a component) and 007 (progress components and quit). The model **extends** bolt 007's model: the WeighingSession aggregate, the evaluation rules and the scale selection stay as approved. This document adds only what these four stories need. Overshoot resolution and override (bolt 012), and batch completion and write-back (bolt 014), are marked *later*.

Sources:
- **Stories:** 004/004, 004/005, 004/006, 004/007; unit brief 004.
- **Requirements:** FR-4, FR-5, FR-6, FR-7, FR-13, FR-15, FR-19; D-03, D-06, D-07, D-09, D-11; NFR-3, NFR-4, NFR-6, NFR-7; T-05, U-07, U-09; A-09, A-10.
- **Workbook Steps 23 and 25.**
- **Bolt 007:** the domain model, the technical design and ADR-001 to ADR-003 (documents only; no source code was read in this stage).

## Bounded Context

Unchanged: **Weighing Session**, the core domain. This bolt adds the operator's commands on the active component:

- **re-tare**;
- **verify scan**;
- **confirm**;
- **quit**.

It also adds the **WeighingRecord** they produce.

| Context | Relationship | What crosses the boundary (new in this bolt) |
|---------|--------------|----------------------------------------------|
| Devices (unit 002) | Upstream, through `SCALE_GATEWAY` | **Tare** (`tare(scaleId)`), plus the latest reading re-read at confirm time (T-05) |
| Batch & Recipe (unit 003) | Upstream | Only for a scanned code: "is this a known batch id?" (story 005 edge case). Everything else comes from the session's recipe snapshot (ADR-003). |
| Station UI (unit 006) | Downstream | The four commands and their answers; the session view gains `actualMg`, `verification` and `colour` per component. The UI keys arrive in bolt 011. |
| Ticket (unit 005), history (bolt 014) | Downstream, *later* | Read the WeighingRecords |

## Domain Entities

| Entity | Properties | Business Rules |
|--------|------------|----------------|
| **WeighingSession** (aggregate root, from bolt 007) | unchanged: `sessionId`, `batchId`, `operatorId`, `status` (ACTIVE / COMPLETE), `startedAt`, `completedAt`, `components`. `activeSeq` is now **null when every component is CONFIRMED** (see decision 6). | All commands of this bolt act on the **active component only**, and only while the session is ACTIVE. Every command names the seq it targets, so stale or out-of-order requests are refused (D-03). |
| **SessionComponent** (from bolt 007) | adds `colour` (recipe snapshot), `verification` (UNVERIFIED / VERIFIED / MISMATCH), `actualMg` (null until confirmed) | **State only moves forward:** PENDING → ACTIVE → CONFIRMED (D-03, NFR-7). Quit does **not** change the state (decision 4). Verification belongs to the ACTIVE component; it starts UNVERIFIED and is cleared back to UNVERIFIED by a quit. `actualMg` is set exactly once, by the confirmation, and equals the record's `actualMg`. |
| **WeighingRecord** (new, insert-only) | `recordId` (UUID), `sessionId`, `batchId`, `seq`, `dyestuffCode`, `name`, `lotNo`, `containerId`, `tareMg`, `scaleId`, `actualMg`, `targetMg`, `tolMinMg`, `tolMaxMg`, `result` (IN_TOLERANCE; OVERRIDDEN *later*, bolt 012), `operatorId`, `confirmedAt`, `stable` | **Never updated or deleted** (NFR-7, FR-13 AC5). **At most one record per (session, seq)**, which is what makes a double tap safe (story 006 edge case). All identity fields are **snapshots** from the session component, so a later master-data change never rewrites history. `tareMg` is the container tare applied (story 004 AC4, e.g. 214 000 mg). Created in the **same transaction** as the component's move to CONFIRMED and the next component's activation (story 006 technical note; NFR-3). |
| **AuditEvent** (from bolt 007, insert-only) | unchanged shape; new `type` values: **RETARE**, **SCAN_VERIFIED**, **SCAN_MISMATCH**, **COMPONENT_CONFIRMED**, **CONFIRM_BLOCKED**, **ABANDON** | Never updated or deleted. Each carries `operatorId`, `at` and `seq` in its payload (FR-19). An action refused for a device fault (`503`) or for sequence (`409`) writes **no** event: "nothing is logged as done" (story 004 AC5). |
| **Operator** (from bolt 007) | unchanged | The session's current operator is the operator on every record and event. |

## Value Objects

Bolt 007's value objects are unchanged: `Mg`, `ToleranceBand`, `WeightZone`, `ScaleSelection`, `ScaleThreshold`, `Reading`, `Evaluation`, `DeviceHealth`, `StationStatus`. New or extended:

| Value Object | Properties | Constraints |
|--------------|------------|-------------|
| **Verification** | UNVERIFIED / VERIFIED / MISMATCH, plus `scannedCode` and `at` of the last scan | VERIFIED only when the scanned code equals the component's `dyestuffCode` exactly (after trimming). Any other dyestuff-looking code is MISMATCH. A known **batch id** is not a dyestuff scan: the scan is ignored with "Scan the dyestuff code" and the state does not change (story 005 edge case). |
| **IdentityPolicy** | `requireDyestuffScan` (boolean, default **false**) | Station configuration (D-09 "Should"; story 005 technical note). false: an UNVERIFIED component may be confirmed on tolerance alone. true: only a VERIFIED component may be confirmed. A **MISMATCH always blocks** confirmation, under both settings (story 005 AC4). |
| **Evaluation** (extended) | `blockedBy` gains **IDENTITY_MISMATCH** and **IDENTITY_NOT_VERIFIED** | `canConfirm` now also needs identity to pass (decision 2). The order of `blockedBy` becomes: SCALE_OFFLINE → CONTAINER_MISSING → IDENTITY_MISMATCH / IDENTITY_NOT_VERIFIED → OUT_OF_RANGE → OVER_TOLERANCE / UNDER_TOLERANCE. The zone, remaining, bar and surplus rules are unchanged. |
| **ScanResult** | `outcome` (VERIFIED / MISMATCH / NOT_A_DYESTUFF_CODE), `expectedCode`, `scannedCode` | The answer to a verify scan. A MISMATCH carries the expected code so that the UI can say "Wrong dyestuff — expected DYE-4471" (FR-4 AC4). |
| **ConfirmationResult** | `record`, `nextActiveSeq` (or null when every component is confirmed), the tare outcome for the next component | What a successful confirmation returns. |

### Command rules

All weights are integer mg. **"Active"** means the session is ACTIVE and the seq named in the command equals `activeSeq`. Checks run in the order given; the first failure is the answer.

**Common sequence checks** (all four commands):
1. Session not ACTIVE → `409 SESSION_NOT_ACTIVE`.
2. Seq unknown → `404 COMPONENT_NOT_FOUND`.
3. Seq already CONFIRMED → `409 ALREADY_CONFIRMED`. This covers the second tap of a double tap, and re-tare of a confirmed component (story 004 AC3).
4. Seq not the active one (PENDING) → `409 OUT_OF_SEQUENCE` (story 007 AC2).

**Re-tare** (story 004; D-06):
1. The common checks.
2. `SCALE_GATEWAY.tare(component.scaleId)`. If the scale is unavailable → `503 SCALE_UNAVAILABLE` and **no** event.
3. On success: a **RETARE** event (operator, time, seq, scaleId). The next reading is net 0.

Re-tare is allowed in every zone, including overshoot (story 004 edge case; FR-14 recovery). Verification is kept, because the container has not changed.

**Verify scan** (story 005; D-09):
1. The common checks.
2. The code is a known batch id → `NOT_A_DYESTUFF_CODE`; nothing changes and no event is written.
3. The code equals `dyestuffCode` → VERIFIED and a **SCAN_VERIFIED** event.
4. Any other code → MISMATCH and a **SCAN_MISMATCH** event (decision 3).

A later correct scan turns a MISMATCH into VERIFIED. A later wrong scan turns a VERIFIED into MISMATCH: the last scan wins.

**Confirm** (story 006; FR-13; T-05):
1. The common checks.
2. No container assigned → `409 CONTAINER_MISSING` (bolt 007's block). Identity: MISMATCH → `409 IDENTITY_NOT_VERIFIED`; `requireDyestuffScan` and UNVERIFIED → `409 IDENTITY_NOT_VERIFIED`.
3. The server **re-reads the latest reading** through `SCALE_GATEWAY` (T-05: nothing the client sent is trusted). Unavailable → `503 SCALE_UNAVAILABLE`.
4. Evaluate the reading with bolt 007's `WeightEvaluator`:
   - out of range (negative, or above the scale capacity; U-09) → `422 OUT_OF_RANGE`;
   - zone not OK → `422 OUT_OF_TOLERANCE`.

   Each `422` writes a **CONFIRM_BLOCKED** event with the reading and the reason (decision 3); no record is created.
5. Otherwise, in **one transaction**:
   - insert the WeighingRecord (`result` IN_TOLERANCE, `actualMg` = the re-read weight, `stable` as read);
   - set the component CONFIRMED with `actualMg`;
   - write a **COMPONENT_CONFIRMED** event;
   - make the next PENDING component ACTIVE (`activeSeq` = next seq, or null when none is left).

   A unique (session, seq) record makes a concurrent second confirm fail with `409 ALREADY_CONFIRMED`.
6. **After the commit:** tare the next component's scale (see Tare on activation).

Stability does not gate (T-05; U-07 open): an unstable reading in band is confirmed, and `stable` is stored on the record.

**Quit** (story 007; D-07):
1. The common checks.
2. Read the current weight for the log, if the scale answers. Otherwise the weight is unknown, and the quit still happens (decision 4).
3. Write an **ABANDON** event (operator, time, seq, the weight discarded or null; "nothing on the scale" logs 0).
4. Reset the component's verification to UNVERIFIED.

The component **stays ACTIVE**, the session stays ACTIVE, and the batch stays WEIGHING. Confirmed components are untouched. Re-selecting the batch resumes at this component (bolt 007 resume, story 007 AC4).

**Tare on activation** (story 004 AC1; FR-7 AC2): whenever a component becomes ACTIVE (session start, a resume, the next component after a confirm), the session issues `SCALE_GATEWAY.tare(scaleId)` so that weighed-now starts at 0. This is a **device side effect after the commit**, never part of the transaction (decision 1). If it fails:
- the confirm, start or resume still succeeds;
- the answer says the tare failed, with its code;
- the live view shows what the scale reads;
- the operator presses Re-tare (F2) once the scale is back.

## Aggregates

| Aggregate Root | Members | Invariants |
|----------------|---------|------------|
| **WeighingSession** | SessionComponent (1..n) with their Verification; the WeighingRecords are created by it but stored apart (insert-only facts referencing the session) | Bolt 007's invariants 1-5 hold. New:<br>6. **Exactly one ACTIVE component while any component is unconfirmed;** none when all are CONFIRMED (story 007 technical note).<br>7. A component is CONFIRMED **if and only if** exactly one WeighingRecord exists for its (session, seq), and its `actualMg` equals that record's.<br>8. A record is only created for the active component, with the session ACTIVE and the identity passing, from a server-read reading in band and in range.<br>9. Quit never changes a component's state, and never touches CONFIRMED components or records.<br>10. Verification is meaningful only on the ACTIVE component; a CONFIRMED component keeps its last value as a historical fact. |

## Domain Events

Each event is persisted as an AuditEvent in the same transaction as the change it describes.

| Event | Trigger | Payload |
|-------|---------|---------|
| **ScaleRetared** (RETARE) | Re-tare succeeded | sessionId, seq, scaleId, operatorId, at |
| **DyestuffVerified** (SCAN_VERIFIED) | A scanned code matched the active component | sessionId, seq, code, operatorId, at |
| **DyestuffMismatched** (SCAN_MISMATCH) | A scanned code did not match | sessionId, seq, scannedCode, expectedCode, operatorId, at |
| **ComponentConfirmed** (COMPONENT_CONFIRMED) | Confirmation committed | sessionId, seq, recordId, actualMg, result, nextActiveSeq, operatorId, at |
| **ConfirmBlocked** (CONFIRM_BLOCKED) | A confirm refused for the weight (`422`) | sessionId, seq, weightMg, reason (OUT_OF_TOLERANCE / OUT_OF_RANGE), operatorId, at |
| **ComponentAbandoned** (ABANDON) | Quit | sessionId, seq, discardedMg (or null if the scale did not answer), operatorId, at |

The automatic tare on activation is not an event (decision 1). *Later bolts:* OverrideApproved (012), SessionCompleted and WriteBackAttempted (014).

## Domain Services

| Service | Operations | Dependencies |
|---------|------------|--------------|
| **WeightEvaluator** (pure, from bolt 007; extended) | `evaluate(component, reading, capacityMg, identity)` → Evaluation, now including the identity check | none |
| **ComponentCommandPolicy** (pure, new) | `checkSequence(session, seq)` → ok, or SESSION_NOT_ACTIVE / COMPONENT_NOT_FOUND / ALREADY_CONFIRMED / OUT_OF_SEQUENCE; `checkIdentity(verification, policy)` → ok or IDENTITY_NOT_VERIFIED; `verify(component, code, isBatchId)` → ScanResult | none |
| **WeighingSession** methods (pure, on the aggregate) | `confirm(seq, reading, at)` → record + next active seq; `markVerification(seq, result)`; `abandon(seq)`. They enforce invariants 6-10 and return the events. | none |
| **ComponentCommands** (application, new) | `retare`, `verifyScan`, `confirm`, `quit`, each `(sessionId, seq, …)`. Loads the session, runs the policy, calls the gateway, persists the change, record and events in one transaction, then the post-commit tare. | WeighingSessionRepository, WeighingRecordRepository, AuditEventRepository, `SCALE_GATEWAY` (`readWeight`, `tare`, `listScales` for capacity), Batch & Recipe (is-batch-id lookup), IdentityPolicy config |
| **SessionStarter** (application, from bolt 007; extended) | After a start or a resume commits, tare the active component's scale | as before, plus `SCALE_GATEWAY.tare` |
| **LiveEvaluation** (application, from bolt 007; extended) | Passes the active component's verification and the IdentityPolicy to the evaluator; returns `activeSeq: null` with no reading when every component is confirmed | as before, plus IdentityPolicy |

## Repository Interfaces

| Repository | Entity | Methods |
|------------|--------|---------|
| **WeighingSessionRepository** (from bolt 007) | WeighingSession | as before. `save(session, events, record?)` writes the session, its components, the events and the optional record in **one transaction**, and fails on a second record for the same (session, seq). |
| **WeighingRecordRepository** (new) | WeighingRecord | `findBySession(sessionId)`, `findBySessionAndSeq(sessionId, seq)`. **No update or delete method** (insert happens only through the session save). The database also refuses updates and deletes (FR-13 AC5); how is a design-stage question. |
| **AuditEventRepository** (from bolt 007) | AuditEvent | unchanged: `append`, `listBySession`. Insert and read only. |

## Ubiquitous Language

New terms (bolt 007's glossary still applies):

| Term | Definition |
|------|------------|
| Tare | Making the scale read 0 net with the empty container on it; done automatically when a component becomes active |
| Re-tare (F2) | The operator taring the active component again to restart it; logged as RETARE; not allowed once confirmed |
| Container tare | The container's weight from the WeighingMS container master (e.g. C-12, 214.0 g), stored on the record as `tareMg` |
| Verify scan | Scanning the dyestuff container's code to check it is the active component's dyestuff |
| Verified / mismatch | The active component's identity state after the last scan: "✓ verified", or "Wrong dyestuff — expected {code}" |
| Confirm (F1) | Turning the current in-band reading into a permanent WeighingRecord and moving to the next component |
| Weighing record | The immutable proof of one confirmed component: what, how much, by whom, where, on which scale and when |
| Actual | The net weight recorded at confirmation, re-read by the server (shown "✓ 1241.5" on the rail) |
| Snapshot | Target, tolerance limits and identity copied onto the record, so history never changes |
| Blocked confirm | A confirmation refused because of the weight (out of tolerance or out of range); logged |
| Quit (F4) / abandon | Leaving the active component unconfirmed: its weight is discarded, ABANDON is logged, and the batch can be resumed at the same component |
| Out of sequence | Any command for a component that is not the active one |

## Workbook mapping

- **Step 23 (progression):** Blue RSPL → Red RB → Yellow RGB → Sodium Sulphate → Soda Ash, strictly through invariant 6 and the sequence checks. "A component cannot be marked complete unless its weight is valid" is invariant 8. "The batch cannot complete until all components are complete" belongs to completion (bolt 014); this bolt guarantees only that `activeSeq` is null exactly when all five are CONFIRMED.
- **Step 25 (confirmation):**
  - "Valid? → confirm enabled" is the server's `canConfirm`.
  - The record holds actual weight, operator, component (seq, code, name), lot, container, tare, scale and timestamp, plus the target and limit snapshots and the result (`STEP-25-transaction.json`).

## Decisions for this model (for review at this checkpoint)

1. **Tare on activation is a post-commit side effect, and a failed tare does not undo the confirmation.**
   - The record must be durable at `200` (NFR-3), and a scale call cannot be part of a database transaction.
   - If the tare fails, the answer says so and the operator re-tares with F2.
   - The automatic tare writes no audit event: FR-19 AC4 names RETARE (the operator's action), not the automatic tare.
   - Tare also runs on **start and resume** (the component "becomes active"), so a resumed component starts at 0.
2. **Identity is part of `canConfirm`.**
   - A mismatch (and, when the station requires scans, a missing scan) makes `canConfirm` false, with the new `blockedBy` values IDENTITY_MISMATCH / IDENTITY_NOT_VERIFIED.
   - This keeps one server verdict for the Confirm key (story 005 AC2: "canConfirm stays false").
   - Default `requireDyestuffScan` = **false** (story 005 technical note).
   - The UI shows the badge and warning in bolt 011.
3. **Two audit types beyond the story text:**
   - **SCAN_MISMATCH:** the story names only SCAN_VERIFIED, but a wrong-dyestuff scan is the event a supervisor most needs in the trail.
   - **CONFIRM_BLOCKED** for `422`s: the unit brief lists "blocked confirm" among the audit events.

   Both are additions to review. Without them, a mismatch and a refused confirm would leave no trace.
4. **Quit keeps the component ACTIVE; there is no ABANDONED state.**
   - The unit brief's entity table lists ABANDONED. Bolt 007's model (approved) said a quit "returns it to ACTIVE-on-resume".
   - Not storing ABANDONED keeps invariant 6 simple: there is always exactly one ACTIVE component.
   - The ABANDON event is the record of the quit, and resume needs no change.
   - If the scale is offline at quit, the quit still happens and logs the weight as unknown (null). The operator must always be able to leave.
5. **Confirm checks identity before re-reading the scale.** Bad identity is refused with `409` even while the scale is offline. Two reasons:
   - the operator learns about the wrong dyestuff first;
   - no scale read is wasted on a confirm that can't succeed.
6. **After the last component is confirmed,** `activeSeq` is null, but the session stays **ACTIVE**. Completing the batch (COMPLETE, total dispensed, write-back) is story 010 in bolt 014, so this bolt doesn't invent a completion. The live view then answers `activeSeq: null` with no reading.
7. **The record stores `stable`** (the reading's flag at confirmation), because confirmation is allowed unstable (T-05) and U-07 is open. The stored flag lets the team see later how often that happened. It is the only record field beyond the FR-13 list.
8. **The session view gains `colour` per component** (story 005 AC5: the view exposes "name, code, colour, lot, container, tare and scale"). Colour joins the recipe snapshot at session start (ADR-003). Sessions started before this bolt have no colour, and the UI keeps its grey fallback for them.
9. **Status codes:**
   - `409` for sequence, container and identity: SESSION_NOT_ACTIVE, ALREADY_CONFIRMED, OUT_OF_SEQUENCE, CONTAINER_MISSING, IDENTITY_NOT_VERIFIED;
   - `422` for the weight: OUT_OF_TOLERANCE, OUT_OF_RANGE;
   - `503 SCALE_UNAVAILABLE` for the device;
   - `404` for an unknown session or seq.

   Most come from the stories. **OUT_OF_RANGE (`422`)** and **SESSION_NOT_ACTIVE (`409`)** are new names, needed for U-09 and for commands on a completed session.
