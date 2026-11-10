---
id: 002-select-scale-automatically
unit: 004-weighing-session
intent: 001-assisted-weighing-station
status: complete
priority: must
created: '2026-11-04T12:21:39Z'
assigned_bolt: 007-weighing-session
implemented: true
---

# Story: 002-select-scale-automatically

## User Story

**As an** operator
**I want** the station to pick the right scale for each component automatically
**So that** small dyestuff quantities are weighed on the precision scale and bulk auxiliaries on the floor scale, without my having to think about it

## Requirements

FR-8 · D-01 · NFR-15 · BR-05 · A-06 · WB-21

## Acceptance Criteria

- [ ] **Given** Blue RSPL, Red RB, Yellow RGB (≤ 2,000 g), **When** active, **Then** `scale-3kg` ("3 kg precision"), unit g
- [ ] **Given** Sodium Sulphate, Soda Ash (> 2,000 g), **When** active, **Then** `scale-32kg` ("32 kg floor"), unit kg
- [ ] **Given** a target of exactly 2,000,000 mg, **When** evaluated, **Then** 3 kg; at 2,000,100 mg → 32 kg (unit test)
- [ ] **Given** progression from Yellow RGB to Sodium Sulphate, **When** it advances, **Then** the session view reports the new scale and the live-weight source switches
- [ ] **Given** the threshold changed in configuration, **When** evaluated, **Then** selection follows it without a code change

## UI/UX Impact

Scale badge "Scale selected · 3 kg precision · automatic"; units and precision of all readouts; rail meta `{code} · {scale}`.

## API Dependencies

Consumes `ScaleGateway.listScales`; the session view exposes `scaleId`.

## Test Expectations

- Pure domain test: threshold boundaries, 100% branches.

## Technical Notes

- A target above the selected scale's capacity → `NO_SUITABLE_SCALE` (defensive; not in the seed).

## Dependencies

### Requires
- 004/001, 002/001

### Enables
- 004/003, 004/004, 006/003

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Selected scale offline | Selection unchanged; confirm blocked (004/006); no automatic fallback to the other scale |

## Out of Scope

- Operator manual scale choice
