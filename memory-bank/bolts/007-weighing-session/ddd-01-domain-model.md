---
unit: 004-weighing-session
bolt: 007-weighing-session
stage: model
status: complete
updated: 2026-11-10T11:42:50Z
---

# Static Model - Weighing Session (bolt 007 slice)

Scope of this bolt: stories 001 (start or resume a session), 002 (automatic scale selection), 003 (live evaluation against tolerance) and 013 (station status aggregation). The model is written so that bolts 010, 012 and 014 extend it (confirmation, re-tare, quit, overshoot, override, completion, write-back) without reshaping it. Elements those bolts own are marked *later* and are not built now.

Sources: unit brief 004, stories 004/001, 002, 003, 013; requirements D-01, D-02, D-03, D-05, D-07, D-12, D-13, NFR-3, NFR-4, NFR-6, NFR-7, NFR-15, T-05, U-07, U-08, U-09; Workbook Steps 21-22.

## Bounded Context

**Weighing Session** - the core domain. It owns the rules from "a selected batch is started" to (in later bolts) "batch complete and written back": which component is active, which scale it is weighed on, and how a live reading compares with the component's target and tolerance.

Relationships with other contexts:

| Context | Relationship | What crosses the boundary |
|---------|--------------|---------------------------|
| Batch & Recipe (unit 003) | Upstream, customer-supplier | The selected batch (must be RELEASED → WEIGHING, or WEIGHING to resume) and its **station recipe**: per line seq, code, name, target, tolerance, uom, lot, container, tare |
| Devices (unit 002) | Upstream, through `SCALE_GATEWAY` / `SCANNER_GATEWAY` | Scale list with capacities, live readings, device status |
| Printer (unit 005) | Upstream, through `PRINTER_GATEWAY` | Printer status only (for the strip) |
| OrgaTEX (unit 001) | Upstream, through `ORGATEX_GATEWAY` | Reachability for the strip (write-back is *later*, bolt 014) |
| Station UI (unit 006) | Downstream | Session view, live evaluation, station status - the UI applies no rules |

The context never talks to a dummy or another context's tables directly; it only uses the gateways and the batch & recipe service.

## Domain Entities

| Entity | Properties | Business Rules |
|--------|------------|----------------|
| **WeighingSession** (aggregate root) | `sessionId` (UUID), `batchId`, `operatorId`, `status` (ACTIVE / COMPLETE), `startedAt`, `completedAt` (null until *later*), `components` (ordered by seq) | One session per weighing of one batch. While ACTIVE, exactly one component is ACTIVE: the lowest seq that is not CONFIRMED (strict recipe sequence, D-03). Persisted on every transition (story 001 technical note). A COMPLETE session cannot be started again. |
| **SessionComponent** | `seq`, recipe snapshot (`dyestuffCode`, `name`, `uom`, `lotNo`, `containerId`, `tareMg`, `target`, `tolerance`), `scaleId`, `state` (PENDING / ACTIVE / CONFIRMED) | The recipe line as it was when the session started (see decision 2). Its scale is chosen once by the scale-selection policy. Only *later* operations (confirm, bolt 010) move it to CONFIRMED; a quit (bolt 010) returns it to ACTIVE-on-resume with its unconfirmed weight discarded. |
| **Operator** | `operatorId`, `name`, `shift` | Training-grade identity chosen from a seeded list at session start, no password (D-12). Default "R. Karim · Shift A". Reference data, not changed by this context. |
| **AuditEvent** (insert-only) | `eventId`, `sessionId`, `type`, `operatorId`, `payload`, `at` | Never updated or deleted (NFR-7). This bolt writes SESSION_STARTED, SESSION_RESUMED and OPERATOR_CHANGE; later bolts add RETARE, ABANDON, BLOCKED_CONFIRM, WRITE_BACK_ATTEMPT and so on. |

*Later, not in this bolt:* `WeighingRecord` (insert-only, bolt 010), `OverrideEvent` and `Supervisor` (bolt 012), the session's `writeBack` state (bolt 014).

## Value Objects

| Value Object | Properties | Constraints |
|--------------|------------|-------------|
| **Mg** | integer milligrams | Integers only, never floating point (NFR-6). Targets and tolerances are ≥ 0; a **reading** may be negative (container lifted, U-09). Grams / kilograms appear only when the UI formats a value. |
| **ToleranceBand** | `targetMg`, `toleranceMg` → `minMg = target − tol`, `maxMg = target + tol` | Inclusive at both limits (D-02). Tolerance comes from the recipe; WeighingMS never derives it. Tolerance 0 → only exactly the target is in band. Yellow RGB: 93 500 – 94 500 mg. |
| **WeightZone** | UNDER / NEAR / OK / OVER | Evaluated in this order: weight > max → OVER; weight ≥ min → OK; weight × 10 ≥ target × 9 → NEAR (≥ 90% of target, below the lower limit, D-05); otherwise UNDER. Integer comparison only. |
| **ScaleSelection** | `scaleId`, `label` ("3 kg precision" / "32 kg floor"), `uom` (g / kg), `capacityMg` | Result of the scale-selection policy for one component. |
| **ScaleThreshold** | `thresholdMg` (default 2 000 000) | Station configuration, not code (D-01, NFR-15). |
| **Reading** | `scaleId`, `weightMg`, `stable`, `at`, or *unavailable* with the scale error | The latest net weight from the selected scale through `SCALE_GATEWAY`. `stable` is shown but does not gate confirmation (T-05, U-07 open). |
| **Evaluation** | `zone`, `remainingMg`, `barMaxMg`, `fillMg`, `targetMg`, `minMg`, `maxMg`, `surplusMg`, `canConfirm`, `blockedBy` | Pure function of (component, reading, scale capacity). See the rules below. |
| **DeviceHealth** | `state` (online / offline / unknown), `errorCode` (when offline), `checkedAt` | One per dependency in the station status. |
| **StationStatus** | `scale3kg`, `scale32kg`, `scanner`, `printer`, `orgatex` - each a DeviceHealth | Each entry is independent: one fault never marks another entry offline (story 013 AC2). |

### Evaluation rules (story 003)

All in integer mg; "weight" is the reading's `weightMg`.

1. **Zone** - as WeightZone above.
2. **Still to weigh**: `remainingMg = max(target − weight, 0)` - never negative. Yellow RGB at 60 000 mg → 34 000 mg.
3. **Bar**: `barMaxMg = target × 4 / 3`, rounded to the nearest mg (Yellow RGB: 125 333 mg, shown "125.3 g"). The target line sits at 75% of the bar by construction. `fillMg = min(max(weight, 0), barMaxMg)` - the fill is capped at 100% and never negative.
4. **Surplus**: `surplusMg = weight − target` when the zone is OVER, otherwise 0 (FR-14 wording; Yellow RGB at 96 400 mg → 2 400 mg). How a surplus is *resolved* is bolt 012 / WB-24 (U-08).
5. **Can confirm** only when all hold: zone OK; the reading is available (scale online); `0 ≤ weight ≤ capacityMg` (U-09 interim: a negative or over-capacity value is shown but is not confirmable). `blockedBy` names the first failing reason: `SCALE_OFFLINE`, `OUT_OF_RANGE`, `UNDER_TOLERANCE`, `OVER_TOLERANCE`.

Mandatory boundaries (Workbook Step 22): Yellow RGB 94 000 ± 500 mg → 93 400 UNDER / no; 93 500, 94 000, 94 500 OK / yes; 94 600 OVER / no. Sodium Sulphate 24 000 000 ± 120 000 mg → 23 880 000 and 24 120 000 OK; 23 879 000 and 24 121 000 not OK.

### Scale selection rule (story 002)

`target ≤ thresholdMg` → `scale-3kg` (3 kg precision, g); otherwise `scale-32kg` (32 kg floor, kg). 2 000 000 mg → 3 kg; 2 000 100 mg → 32 kg. If the selected scale's capacity is below the target → `NO_SUITABLE_SCALE` (defensive, not in the seed). An offline selected scale does **not** change the selection: there is no fallback to the other scale (story 002 edge case).

## Aggregates

| Aggregate Root | Members | Invariants |
|----------------|---------|------------|
| **WeighingSession** | SessionComponent (1..n), its ScaleSelections and ToleranceBands | 1. At most one non-COMPLETE session per batch (so a double tap on selection can never create two sessions - bolt 006 note). 2. While ACTIVE: exactly one ACTIVE component, and it is the lowest seq not CONFIRMED; every lower seq is CONFIRMED, every higher seq PENDING. 3. Component seqs are unique and ordered as in the recipe. 4. A CONFIRMED component is never un-confirmed (*later* operations respect this). 5. `operatorId` always names a known operator; a change is recorded as OPERATOR_CHANGE. |

Operator and AuditEvent are separate (Operator is reference data; AuditEvents are insert-only facts that reference the session by id).

## Domain Events

| Event | Trigger | Payload |
|-------|---------|---------|
| **SessionStarted** | First start for a batch: a new session is created | sessionId, batchId, operatorId, activeSeq (1), at |
| **SessionResumed** | Start requested for a batch with an ACTIVE session (after a quit or a restart) | sessionId, batchId, operatorId, activeSeq, confirmedSeqs, at |
| **OperatorChanged** | A session is resumed by a different operator (story 001 edge case) | sessionId, fromOperatorId, toOperatorId, at |

Each event is persisted as an AuditEvent in the same transaction as the session change. *Later bolts:* ComponentConfirmed, ComponentAbandoned, ScaleRetared, ConfirmBlocked, OverrideApproved, SessionCompleted, WriteBackAttempted.

## Domain Services

| Service | Operations | Dependencies |
|---------|------------|--------------|
| **ScaleSelectionPolicy** (pure) | `select(targetMg, thresholdMg, scales) → ScaleSelection` or NO_SUITABLE_SCALE | none (threshold and scale capacities are passed in) |
| **WeightEvaluator** (pure) | `evaluate(component, reading, capacityMg) → Evaluation` | none |
| **SessionStarter** (application) | `startOrResume(batchId, operatorId) → SessionView`: refuses a COMPLETE session (`409 BATCH_ALREADY_WEIGHED`); resumes an ACTIVE one at its active component; otherwise builds a new session from the station recipe, selecting a scale per component | Batch & Recipe service (selected batch + station recipe), `SCALE_GATEWAY.listScales`, ScaleThreshold config, WeighingSessionRepository, OperatorRepository, AuditEventRepository |
| **LiveEvaluation** (application) | `evaluateActive(sessionId) → { component, scale, reading, evaluation }` | WeighingSessionRepository, `SCALE_GATEWAY.readWeight`, WeightEvaluator |
| **StationStatusAggregator** (application) | `getStatus() → StationStatus`: checks the five dependencies in parallel, each with its own timeout; a check that fails or times out is that entry offline with its error code | `SCALE_GATEWAY`, `SCANNER_GATEWAY`, `PRINTER_GATEWAY`, `ORGATEX_GATEWAY` |

## Repository Interfaces

| Repository | Entity | Methods |
|------------|--------|---------|
| **WeighingSessionRepository** | WeighingSession (with components) | `findOpenByBatch(batchId)`, `findLatestByBatch(batchId)`, `findById(sessionId)`, `create(session, event)` (rejects a second open session for the batch), `save(session, events)` |
| **OperatorRepository** | Operator | `list()`, `findById(operatorId)` |
| **AuditEventRepository** | AuditEvent | `append(event)`, `listBySession(sessionId)` (insert and read only - no update or delete) |

## Ubiquitous Language

| Term | Definition |
|------|------------|
| Session | One weighing of one batch by the station, from start to completion; resumable while ACTIVE |
| Active component | The one recipe line being weighed now; always the lowest seq not yet confirmed |
| Resume | Starting a batch that already has an ACTIVE session: the same session continues at its active component with confirmed lines kept |
| Target | The quantity the recipe asks for, in mg |
| Tolerance / band | ± mg from the recipe; the band [target − tol, target + tol] is inclusive |
| Weighed now | The latest net reading of the selected scale, in mg |
| Still to weigh (remaining) | max(target − weighed now, 0) |
| Zone | UNDER (< 90% of target), NEAR (≥ 90%, below band), OK (in band), OVER (above band) |
| Bar max | target × 4/3 - display scale of the progress bar; the target sits at 75% |
| Surplus | weighed now − target when OVER (resolution decided at WB-24) |
| Can confirm | The server's verdict that the current reading may be confirmed |
| Scale threshold | Station setting deciding precision vs floor scale (default 2 000 g) |
| Station status | The health of the five dependencies shown in the status strip |

## Decisions for this model (for review at this checkpoint)

1. **Operators in the seed.** Requirements name one operator, "R. Karim · Shift A" (D-12, seed list). The training seed gets only that operator - none invented. The story 001 edge case "different operator resumes" is tested with a second operator created by the test itself, not added to the training seed.
2. **Recipe snapshot at session start.** Each SessionComponent stores its recipe line (target, tolerance, lot, container, tare) and its scale when the session starts. A resume after a restart then continues on exactly the same lines and scales, and the later WeighingRecord snapshots (NFR-7) have one source. A tare changed in the seed applies to sessions started after the change.
3. **Surplus = weighed − target when OVER** (FR-14 wording and the prototype). U-08 stays open for WB-24 / bolt 012, which may change only the resolution, not this evaluation field.
4. **Stability does not gate `canConfirm`** (T-05; U-07 open). The reading's `stable` flag is passed through for display.
5. **Story 001 AC3 (resume after two confirmed + quit) is proven at model and repository level in this bolt**: confirmation and quit arrive in bolt 010, so the test sets two components CONFIRMED directly in the test database and checks the resume lands on seq 3. The full operator flow is re-tested in bolt 010.
6. **Supervisor, WeighingRecord, OverrideEvent and write-back are not modelled in this bolt** - only named, so later bolts extend this aggregate rather than reshape it.
