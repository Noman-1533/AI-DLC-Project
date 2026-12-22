---
id: 008-detect-overshoot-and-surplus
unit: 004-weighing-session
intent: 001-assisted-weighing-station
status: complete
priority: must
created: '2026-11-04T12:21:39Z'
assigned_bolt: 012-weighing-session
implemented: true
---

# Story: 008-detect-overshoot-and-surplus

## User Story

**As an** operator
**I want** to be told clearly when I have dispensed too much, by how much, and what I can do about it
**So that** an over-tolerance weight is never confirmed by mistake

## Requirements

FR-14 · BR-08 · A-08 · G-07 · U-08 · **WB-24 (resolution rule decided there)**

## Acceptance Criteria

- [ ] **Given** Yellow RGB at 96.4 g, **When** evaluated, **Then** zone over, `surplusMg` 2400 (weighed − target, per the prototype), surplus % 2.6, status "OVER TOLERANCE — SURPLUS +2.4 g", and the overshoot panel data "Surplus +2.4 g (+2.6%) — over tolerance"
- [ ] **Given** the over state, **When** a normal confirm is attempted, **Then** `422 OUT_OF_TOLERANCE`
- [ ] **Given** the over state, **When** material is removed back into the band, **Then** zone ok, `canConfirm` true, and the panel is no longer flagged
- [ ] **Given** the over state, **When** the evaluation is returned, **Then** it lists the recovery actions available now: remove material, Re-tare, Quit, Supervisor override
- [ ] **Given** an overshoot, **When** it happens, **Then** no other component's target is recalculated (pending WB-24)
- [ ] **Given** an overshoot first detected for a component, **When** detected, **Then** an OVERSHOOT audit event is written once per episode

## UI/UX Impact

Red readout/bar, status line, surplus panel on V2 (006/005). The prototype's hard-coded recalculation text is **not** reproduced (DV in ui-analysis).

## API Dependencies

Part of the session live-evaluation endpoint.

## Test Expectations

- Domain tests: surplus and percentage in integer mg; boundary 94.5 (ok) / 94.6 (over).

## Technical Notes

- The surplus base (above target or above tolerance max) is **U-08**, to be confirmed at WB-24. Implemented as above target (prototype behaviour) behind one function so it can change in one place.

## Dependencies

### Requires
- 004/003

### Enables
- 004/009, 006/005

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Exactly at the upper limit | ok, no overshoot (inclusive band) |

## Out of Scope

- The compensation / recalculation rule (WB-24 decision, A-08)
