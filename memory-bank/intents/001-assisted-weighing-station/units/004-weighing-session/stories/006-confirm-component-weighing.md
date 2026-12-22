---
id: 006-confirm-component-weighing
unit: 004-weighing-session
intent: 001-assisted-weighing-station
status: complete
priority: must
created: '2026-11-04T12:21:39Z'
assigned_bolt: 010-weighing-session
implemented: true
---

# Story: 006-confirm-component-weighing

## User Story

**As an** operator
**I want** to confirm a component (OK, F1) when its weight is within tolerance, creating a permanent record
**So that** the weighing is traceable and cannot be altered afterwards

## Requirements

FR-13 · FR-5 AC2, FR-6 AC2, FR-7 AC5 · NFR-3, NFR-7 · T-05 · WB-25 · A-09

## Acceptance Criteria

- [ ] **Given** Yellow RGB at 94.2 g, scale online, **When** confirmed, **Then** an insert-only WeighingRecord is created with actualMg 94200, targetMg 94000, tolMinMg 93500, tolMaxMg 94500 (snapshot), operator, component seq, DYE-4471, lot 2026-0387, container C-12, tare 214000, scale-3kg, confirmedAt, result IN_TOLERANCE (WB-25 `STEP-25-transaction.json`)
- [ ] **Given** 93.4 g or 94.6 g with no approved override, **When** confirm is called directly on the API, **Then** `422 OUT_OF_TOLERANCE`; no record
- [ ] **Given** the scale offline, **When** confirm is called, **Then** `503 SCALE_UNAVAILABLE`; no record
- [ ] **Given** the server re-reads the latest reading at confirm time, **When** the client sent a stale "ok", **Then** the server decision wins (T-05)
- [ ] **Given** a record, **When** any update or delete is attempted, **Then** no endpoint exists, and the DB rejects it (insert-only)
- [ ] **Given** `200` returned, **When** the process is killed immediately, **Then** the record exists after restart (NFR-3)

## UI/UX Impact

OK · Confirm (F1) enabled/disabled from `canConfirm`; the rail row turns "✓ 94.2".

## API Dependencies

Consumes `ScaleGateway.readWeight`. Provides the session confirm action.

## Test Expectations

- Domain tests: confirm allowed only in band, online, identity not mismatched.
- Supertest: 200 + record fields; 422; 503; kill-after-200 durability test.

## Technical Notes

- Record + session transition in one DB transaction.
- Idempotency for double-taps: a second confirm for an already-confirmed seq → `409`.

## Dependencies

### Requires
- 004/003, 004/004

### Enables
- 004/007, 004/009, 004/010, 004/012, 006/004

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Double-tap F1 | One record; the second request → `409 ALREADY_CONFIRMED` |
| Unstable but in band | Allowed (T-05: stability does not gate) |

## Out of Scope

- Override confirmation (004/009)
