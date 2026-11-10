---
id: 003-evaluate-weight-against-tolerance
unit: 004-weighing-session
intent: 001-assisted-weighing-station
status: complete
priority: must
created: '2026-11-04T12:21:39Z'
assigned_bolt: 007-weighing-session
implemented: true
---

# Story: 003-evaluate-weight-against-tolerance

## User Story

**As an** operator
**I want** each live reading turned into target, still-to-weigh, a progress position and a clear zone (under / near / ok / over)
**So that** I can see at a glance how much more to dispense and when I am within tolerance

## Requirements

FR-10, FR-11, FR-12 · FR-9 AC3 · D-02, D-05 · NFR-6 · WB-22 · U-09 (interim)

## Acceptance Criteria

- [ ] **Given** Yellow RGB 94.0 g ± 0.5 g, **When** evaluated, **Then** 93.4 g → under, cannot confirm; 93.5 / 94.0 / 94.5 g → ok, can confirm; 94.6 g → over, cannot confirm
- [ ] **Given** Sodium Sulphate 24.000 kg ± 0.120 kg, **When** evaluated, **Then** 23.880 and 24.120 kg → ok; 23.879 and 24.121 kg → not ok
- [ ] **Given** < 90% of target, **When** evaluated, **Then** under; ≥ 90% and below the lower limit → near
- [ ] **Given** Yellow RGB at 60.0 g, **When** evaluated, **Then** remaining 34.0 g; status "DISPENSE — 34.0 g REMAINING"; at or above target, remaining 0 (never negative)
- [ ] **Given** Yellow RGB, **When** evaluated, **Then** bar max 125.3 g (×4/3), target line at 75%, fill capped at 100%, caption "TOLERANCE ±0.5 g (93.5 – 94.5)"
- [ ] **Given** a negative or over-capacity reading, **When** evaluated, **Then** the value is shown and `canConfirm` is false (U-09 interim)
- [ ] **Given** the live reading endpoint for the session, **When** polled, **Then** it returns reading + evaluation (`zone`, `remainingMg`, `barMaxMg`, `canConfirm`, `surplusMg`) so the UI decides nothing

## UI/UX Impact

All of V2's readout colour, bar, target/remaining/tolerance tiles and status line text.

## API Dependencies

Consumes `ScaleGateway.readWeight`. Provides the session live-evaluation endpoint (polled ~10 Hz by 006).

## Test Expectations

- Mandatory boundary tests (coding-standards) as pure domain tests in integer mg; 100% branch coverage.

## Technical Notes

- Value objects `Mg`, `ToleranceBand`, `WeightZone`. No floating point; percentages are computed for display only.

## Dependencies

### Requires
- 004/001, 004/002

### Enables
- 004/006, 004/008, 006/003

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Tolerance 0 | Only exactly the target is ok |
| Rounding: 94.55 g on a 0.1 g display | Evaluation uses mg (94550 → over); display rounds per uom |

## Out of Scope

- Overshoot panel and surplus semantics (004/008)
