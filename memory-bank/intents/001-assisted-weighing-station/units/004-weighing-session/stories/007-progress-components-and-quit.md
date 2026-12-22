---
id: 007-progress-components-and-quit
unit: 004-weighing-session
intent: 001-assisted-weighing-station
status: complete
priority: must
created: '2026-11-04T12:21:39Z'
assigned_bolt: 010-weighing-session
implemented: true
---

# Story: 007-progress-components-and-quit

## User Story

**As an** operator
**I want** the next component to become active automatically after each confirmation, in recipe order, and to be able to quit (F4) a component and return to the queue
**So that** I follow the recipe without skipping, and can stop safely without losing confirmed work

## Requirements

FR-15 · D-03, D-07 · WB-23, WB-30

## Acceptance Criteria

- [ ] **Given** Blue RSPL confirmed at 1241.5 g, **When** the session advances, **Then** Blue is CONFIRMED ("✓ 1241.5"), Red RB is ACTIVE (scale set up and tared), and the progress reads "1 of 5 components weighed"
- [ ] **Given** Red RB active, **When** a confirm or activate for seq 4 is attempted, **Then** `409 OUT_OF_SEQUENCE`; the order Blue → Red → Yellow → Sodium Sulphate → Soda Ash is enforced server-side
- [ ] **Given** Yellow RGB in progress, **When** Quit is confirmed, **Then** the unconfirmed weight is discarded, an ABANDON audit event is logged, the session stays resumable, the batch remains WEIGHING, and confirmed components are retained
- [ ] **Given** quit, **When** the batch is reselected, **Then** it resumes at Yellow RGB (004/001)

## UI/UX Impact

Rail states (dimmed ✓ / highlighted WEIGHING / PENDING); "n of 5 components weighed"; Quit (F4) with a confirm prompt → V1.

## API Dependencies

Provides the session quit action; progression happens inside confirm.

## Test Expectations

- Domain tests: the sequence invariant, the quit transition (100% branches).
- Supertest: 409 out of sequence; quit → audit + resumable.

## Technical Notes

- "Only one ACTIVE component" is an aggregate invariant.

## Dependencies

### Requires
- 004/006

### Enables
- 004/010, 006/004

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Quit with nothing on the scale | Still logged as ABANDON (weight 0) |
| Touching a pending, non-next row | No change (UI), and the API refuses |

## Out of Scope

- Reordering components (not allowed, D-03)
