---
id: 002-simulate-dispense-and-exact-weight
unit: 002-device-integration
intent: 001-assisted-weighing-station
status: complete
priority: must
created: '2026-11-04T12:21:39Z'
assigned_bolt: 003-device-integration
implemented: true
---

# Story: 002-simulate-dispense-and-exact-weight

## User Story

**As a** trainer / tester
**I want** training controls that make a dummy scale dispense towards a landing value, overshoot, take an exact weight, or have material removed
**So that** I can demonstrate the weighing flow and test the tolerance boundaries exactly and repeatably

## Requirements

DB-4 (simulation) · T-02 · supports FR-9, FR-12, FR-14 tests · WB-21, WB-22, WB-24

## Acceptance Criteria

- [ ] **Given** scale-3kg at 0 and a 94.0 g target, **When** `POST /api/_sim/scales/scale-3kg/dispense {"landingMg": 94200}` is called, **Then** the weight rises fast and then eases (prototype-like: step ≈ max(0.4% of target, 5.5% of remaining) per tick), settling at 94.2 g with `isStable` true
- [ ] **Given** a target, **When** `.../overshoot` is called, **Then** it settles above the upper limit (prototype: target + 4.8 × tol → 96.4 g for Yellow RGB)
- [ ] **Given** any state, **When** `.../set-weight {"weightMg": 93400}` is called, **Then** the next reading is exactly 93400 mg (and likewise for 93500, 94000, 94500, 94600)
- [ ] **Given** 96.4 g, **When** `.../remove {"weightMg": 2000}` is called, **Then** the weight eases down to 94.4 g
- [ ] **Given** `isStable`, **When** the weight is changing, **Then** it is false, and true once it settles

## UI/UX Impact

Driven from the simulation panel (006/007), like the prototype's "Simulate dispense / overshoot" buttons. The operator sees only the resulting weight.

## API Dependencies

Provides `/api/_sim/scales/:scaleId/{dispense|overshoot|set-weight|remove}`.

## Test Expectations

- Unit tests of the ramp model with a fake clock (monotone, settles exactly, no overshoot unless requested).
- Supertest: set-weight boundary values read back exactly.

## Technical Notes

- Training-only. The production path never calls it (architecture test, as 001/003).
- The prototype's JS is not copied (WB-20); the behaviour is reimplemented from this description.

## Dependencies

### Requires
- 001-read-live-weight-and-tare

### Enables
- 004 tolerance/overshoot tests, 006/007, 006/008

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| A new dispense while ramping | Retargets from the current weight |
| Landing above capacity | Clamped at capacity + over-capacity flag |

## Out of Scope

- Noise or jitter simulation
