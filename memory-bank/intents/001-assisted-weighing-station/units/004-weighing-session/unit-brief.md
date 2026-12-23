---
unit: 004-weighing-session
intent: 001-assisted-weighing-station
phase: inception
status: complete
unit_type: backend
default_bolt_type: ddd-construction-bolt
created: '2026-11-04T12:04:35Z'
updated: '2026-11-04T12:19:48Z'
---

# Unit Brief: Weighing Session (core domain)

## Purpose

The **Weighing Station as a domain, not a screen**. This unit owns every rule from "batch started" to "batch complete and written back":
- guiding the operator component by component on the right scale;
- deciding whether a weight may be confirmed;
- recording immutable, traceable weighing records;
- handling overshoot and supervisor override;
- completing the batch and orchestrating the OrgaTEX write-back.

## Scope

### In Scope
- **WeighingSession aggregate:**
  - start or resume from a selected batch (from 003);
  - exactly one active component;
  - strict recipe sequence (D-03);
  - Quit/abandon of the active component, logged, returning to the queue with the batch resumable (D-07);
  - resume after restart (NFR-4).
- **Scale selection rule:** target ≤ 2,000 g → `scale-3kg`, otherwise `scale-32kg`; threshold configurable (D-01, NFR-15).
- **Target, remaining and display bar:**
  - remaining = max(target − weight, 0);
  - bar max = target × 4/3;
  - near zone from 90% of target up to the lower limit (D-05).
- **Tolerance evaluation:** inclusive band [target − tol, target + tol] in integer mg; zones under / near / ok / over (D-02, NFR-6).
- **Re-tare** through `SCALE_GATEWAY` (D-06).
- **Component identity verification** from a scan: batch id / dyestuff code must match the active component (D-09, Should).
- **Confirmation:**
  - allowed only in band (or with an approved override) and with the scale online;
  - the server re-validates using the latest reading (T-05);
  - inserts an immutable WeighingRecord with snapshots (target, tolerance min/max), operator, component, code, lot, container, tare, scale, timestamp, and result `IN_TOLERANCE` / `OVERRIDDEN` (NFR-3, NFR-7);
  - `422 OUT_OF_TOLERANCE` otherwise.
- **Overshoot:** detect (> upper limit), calculate surplus (weighed − target and % of target, per the prototype; definition still open as U-08), block normal confirmation, offer the recovery actions. The resolution rule is decided at WB-24 (A-08).
- **Supervisor override:** only outside tolerance; supervisor PIN (hashed, never logged or returned) + reason; an OverrideEvent is recorded (D-08, NFR-12, NFR-13).
- **Batch completion:** only when all components are confirmed (`409 BATCH_INCOMPLETE` otherwise); total dispensed (e.g. 35.322 kg).
- **Write-back orchestration:**
  - builds consumption lines;
  - stable `Idempotency-Key` per session;
  - calls `ORGATEX_GATEWAY`;
  - CONFIRMED with time, or PENDING + idempotent Retry (D-13).
- **Operator traceability:** the operator on every record/event; audit trail (FR-19).
- **Station status aggregation** for the strip: scales, scanner, printer and OrgaTEX status read through the gateways.

### Out of Scope
- Device simulation (002).
- OrgaTEX storage (001).
- Ticket layout and printing (005).
- Rendering (006).
- Offline sync and calibration enforcement (deferred).

---

## Assigned Requirements

| FR | Requirement | Priority |
|----|-------------|----------|
| FR-4 | Component identification | Must (1–2), Should (3–4) |
| FR-7 | Tare / re-tare | Must |
| FR-8 | Scale selection | Must |
| FR-10 | Target quantity | Must |
| FR-11 | Remaining quantity | Must |
| FR-12 | Tolerance | Must |
| FR-13 | Confirmation | Must |
| FR-14 | Overshoot (detection, surplus, blocking) | Must |
| FR-15 | Component progression | Must |
| FR-16 | Batch completion | Must |
| FR-19 | Operator traceability | Must |
| FR-21 | Supervisor override | Must |

It also orchestrates FR-17 (the contract is owned by 001).

---

## Domain Concepts

### Key Entities
| Entity | Description | Attributes |
|--------|-------------|------------|
| WeighingSession (aggregate root) | One weighing of one batch | sessionId (UUID), batchId, operatorId, status (ACTIVE/COMPLETE), activeSeq, startedAt, completedAt, writeBack {state PENDING/CONFIRMED, idempotencyKey, confirmedAt} |
| SessionComponent | Progress per recipe line | seq, state (PENDING/ACTIVE/CONFIRMED/ABANDONED), scaleId |
| WeighingRecord (insert-only) | Confirmed weighing | recordId, sessionId, seq, dyestuffCode, lotNo, containerId, tareMg, scaleId, actualMg, targetMg, tolMinMg, tolMaxMg, result, operatorId, confirmedAt |
| OverrideEvent (insert-only) | Supervisor approval | supervisorId, reason, actualMg, at |
| AuditEvent (insert-only) | Quit, re-tare, blocked confirm, write-back attempts | type, payload, operatorId, at |
| Operator / Supervisor | Training-grade identities | id, name, shift; pinHash |
| Value objects | — | `Mg`, `ToleranceBand`, `WeightZone`, `Surplus`, `ScaleSelection` |

### Key Operations
| Operation | Description | Inputs | Outputs |
|-----------|-------------|--------|---------|
| startOrResume | Session for a selected batch | batchId, operatorId | Session view |
| evaluate | Zone, remaining, bar, surplus for a reading | reading | Evaluation |
| verifyScan | Identity check | code | ok / mismatch |
| retare | Tare active scale | — | reading |
| confirm | Re-validate + insert record | — | Record; 422/503 |
| requestOverride | PIN + reason → OVERRIDDEN | supervisorId, pin, reason | Record; 403 |
| quit | Abandon active component | reason? | Session (resumable) |
| complete | All confirmed → write back | — | Completion summary; 409 |
| retryWriteBack | Same idempotency key | — | CONFIRMED / PENDING |
| getStationStatus | Strip status | — | statuses |

---

## Story Summary

| Metric | Count |
|--------|-------|
| Total Stories | 13 |
| Must Have | 12 |
| Should Have | 1 |
| Could Have | 0 |

### Stories

| Story ID | Goal | Priority | Status |
|----------|------|----------|--------|
| 001-start-or-resume-session | to identify myself and start weighing a selected batch, or pick up where I left off after a quit or a restart | Must | Planned |
| 002-select-scale-automatically | the station to pick the right scale for each component automatically | Must | Planned |
| 003-evaluate-weight-against-tolerance | each live reading turned into target, still-to-weigh, a progress position and a clear zone (under / near / ok / over) | Must | Planned |
| 004-tare-and-retare-component | the scale tared with the empty container when a component becomes active, and to re-tare (F2) if I need to restart it | Must | Planned |
| 005-verify-dyestuff-by-scan | to scan the dyestuff container's code and be told whether it is the right dyestuff | Should | Planned |
| 006-confirm-component-weighing | to confirm a component (OK, F1) when its weight is within tolerance, creating a permanent record | Must | Planned |
| 007-progress-components-and-quit | the next component to become active automatically after each confirmation, in recipe order, and to be able to quit (F4) a component and return to the queue | Must | Planned |
| 008-detect-overshoot-and-surplus | to be told clearly when I have dispensed too much, by how much, and what I can do about it | Must | Planned |
| 009-supervisor-override | to authorise confirming an out-of-tolerance weight with my PIN and a reason | Must | Planned |
| 010-complete-batch | the batch to complete automatically when the last component is confirmed, with a summary of what was dispensed | Must | Planned |
| 011-write-back-consumption-with-retry | the actual consumption of a completed batch written back to OrgaTEX exactly once, even if OrgaTEX is temporarily down | Must | Planned |
| 012-batch-weighing-history-and-audit | to retrieve a batch's complete weighing history and audit trail | Must | Planned |
| 013-station-status-aggregation | one up-to-date view of the health of both scales, the scanner, the printer and OrgaTEX | Must | Planned |

---

## Dependencies

### Depends On
| Unit | Reason |
|------|--------|
| 002-device-integration | Weight readings, tare, scale list, scanner status |
| 003-batch-recipe-management | Selected batch, station recipe, containers |
| 001-orgatex-integration | Write-back through `ORGATEX_GATEWAY` |

### Depended By
| Unit | Reason |
|------|--------|
| 005-ticket-printing | Completed session + records |
| 006-weighing-station-ui | Weigh and done views, override, status strip |

### External Dependencies
| System | Purpose | Risk |
|--------|---------|------|
| — | Only via gateways | — |

---

## Technical Context

### Suggested Technology
NestJS module `weighing`:
- `domain/` is pure TypeScript with no framework or Prisma imports, so it can reach 100% branch coverage;
- `application/` holds the use-case services;
- `infrastructure/` holds the Prisma repositories.

Insert-only tables; transactional confirm.

### Integration Points
| Integration | Type | Protocol |
|-------------|------|----------|
| 004 → 001/002/005 | Gateways | DI tokens |
| 006 → 004 | API | WeighingMS station REST API |

### Data Storage
| Data | Type | Volume | Retention |
|------|------|--------|-----------|
| Sessions, records, overrides, audit, operators | PostgreSQL, schema `weighingms` | Small | Permanent (insert-only) |

---

## Constraints

- Integer mg only; no floating point in the rules (NFR-6).
- Records and events are never updated or deleted (NFR-7).
- The PIN is never logged or echoed (NFR-13).
- The overshoot resolution rule is **not** decided here; it waits for WB-24.

---

## Success Criteria

### Functional
- [ ] For 94.0 g ± 0.5 g: 93.4 is blocked; 93.5, 94.0 and 94.5 are allowed; 94.6 is blocked (server-side).
- [ ] Yellow RGB → `scale-3kg`; Sodium Sulphate 24 kg → `scale-32kg`.
- [ ] Five components progress strictly; completion is blocked until all are confirmed.
- [ ] Overshoot at 96.4 g → surplus +2.4 g (+2.6%), normal confirm blocked; override with PIN → OVERRIDDEN.
- [ ] Write-back failure → PENDING; Retry → CONFIRMED with no duplicate.
- [ ] A restart mid-batch resumes at the active component.

### Non-Functional
- [ ] Records survive a process kill right after `200` (NFR-3).

### Quality
- [ ] 100% branch coverage on domain rules; ≥ 80% overall (NFR-17).

---

## Bolt Suggestions

| Bolt | Type | Stories | Objective |
|------|------|---------|-----------|
| bolt-weighing-1 | DDD | session, scale selection, tolerance, target/remaining | Core model + evaluation rules |
| bolt-weighing-2 | DDD | confirmation, re-tare, quit, identity, traceability | Records + progression |
| bolt-weighing-3 | DDD | overshoot + override | Surplus, blocking, supervisor override |
| bolt-weighing-4 | DDD | completion + write-back + status aggregation | Completion, idempotent write-back, strip status |

## Notes
U-08 (surplus base) and U-09 (negative or over-capacity weight; interim rule: show the value and block confirmation) are carried. WB-24 decides the overshoot resolution.
