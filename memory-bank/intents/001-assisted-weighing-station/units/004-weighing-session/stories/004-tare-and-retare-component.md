---
id: 004-tare-and-retare-component
unit: 004-weighing-session
intent: 001-assisted-weighing-station
status: complete
priority: must
created: '2026-11-04T12:21:39Z'
assigned_bolt: 010-weighing-session
implemented: true
---

# Story: 004-tare-and-retare-component

## User Story

**As an** operator
**I want** the scale tared with the empty container when a component becomes active, and to re-tare (F2) if I need to restart it
**So that** "Weighed now" always shows only the dyestuff I have dispensed

## Requirements

FR-7 · D-06 · IR-12 · WB-20, WB-30

## Acceptance Criteria

- [ ] **Given** a component becomes active, **When** set up, **Then** `POST /api/scales/:scaleId/tare` is issued through the gateway and weighed-now reads 0.0 g (or 0.000 kg)
- [ ] **Given** an active unconfirmed component, **When** Re-tare is requested, **Then** the scale is tared, weighed-now resets to 0, and a RETARE audit event (operator, time, component) is written
- [ ] **Given** a confirmed component, **When** re-tare is requested for it, **Then** `409` (not allowed)
- [ ] **Given** a confirmation, **When** recorded, **Then** the record stores the container tare applied (e.g. 214000 mg)
- [ ] **Given** the scale offline, **When** re-tare is requested, **Then** `503 SCALE_UNAVAILABLE`; nothing is logged as done

## UI/UX Impact

Re-tare (F2) key; header "TARE 214.0 g"; readout jumps to 0.

## API Dependencies

Consumes `ScaleGateway.tare`. Provides the session re-tare action.

## Test Expectations

- Domain test: allowed only while ACTIVE and unconfirmed.
- Supertest: re-tare → audit row; 409 after confirm; 503 offline.

## Technical Notes

- Unlike the prototype (which only reset the number), this really tares (DV in ui-analysis).

## Dependencies

### Requires
- 004/001, 002/001

### Enables
- 006/004

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Re-tare during overshoot | Allowed; this is one of the recovery actions (FR-14) |

## Out of Scope

- Container weight verification against the master (not required)
