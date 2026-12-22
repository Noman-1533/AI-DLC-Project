---
id: 005-overshoot-panel-and-override-dialog
unit: 006-weighing-station-ui
intent: 001-assisted-weighing-station
status: complete
priority: must
created: '2026-11-04T12:21:39Z'
assigned_bolt: 013-weighing-station-ui
implemented: true
---

# Story: 005-overshoot-panel-and-override-dialog

## User Story

**As an** operator (and supervisor)
**I want** an unmistakable over-tolerance warning with the surplus and my options, and a supervisor PIN dialog for an authorised exception
**So that** overshoots are handled deliberately and accountably

## Requirements

FR-14, FR-21 (UI) · NFR-12, NFR-13 · ui-analysis V2 surplus panel (prototype L545–549, L824–826)

## Acceptance Criteria

- [ ] **Given** Yellow RGB at 96.4 g, **When** shown, **Then** red readout/bar, status "OVER TOLERANCE — SURPLUS +2.4 g", and the surplus panel "Surplus +2.4 g (+2.6%) — over tolerance" with the recovery options (remove material, Re-tare, Quit, Supervisor override); Confirm disabled
- [ ] **Given** material removed into the band, **When** shown, **Then** the panel hides and Confirm re-enables
- [ ] **Given** within tolerance, **When** shown, **Then** Supervisor override is not offered
- [ ] **Given** out of tolerance, **When** Supervisor override is touched, **Then** a dialog asks for the supervisor PIN (masked) and a mandatory reason; while it is open, the status shows "OVERRIDE REQUESTED — AWAITING SUPERVISOR"
- [ ] **Given** a wrong PIN, **When** submitted, **Then** "Invalid supervisor PIN"; no record; the PIN field is cleared
- [ ] **Given** the correct PIN + reason, **When** submitted, **Then** the component is confirmed as OVERRIDDEN and the flow advances
- [ ] **Given** the client, **When** inspected, **Then** the PIN is never stored (state cleared on close) or logged

## UI/UX Impact

The V2 surplus panel and the override dialog. The prototype's hard-coded "recalculation" text is **not** shown (pending WB-24; DV).

## API Dependencies

Live evaluation (004/008), override (004/009).

## Test Expectations

- RTL: the over state; panel hide on recovery; dialog validation; PIN cleared.

## Technical Notes

- Panel wording for the resolution may change after the WB-24 decision.

## Dependencies

### Requires
- 006/004, 004/008, 004/009

### Enables
- 006/008

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Weight returns to the band while the dialog is open | Dialog closes with "Weight now within tolerance — confirm normally" |

## Out of Scope

- Surplus compensation UI (WB-24)
