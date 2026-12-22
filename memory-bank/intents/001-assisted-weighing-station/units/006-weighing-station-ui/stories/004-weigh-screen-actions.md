---
id: 004-weigh-screen-actions
unit: 006-weighing-station-ui
intent: 001-assisted-weighing-station
status: complete
priority: must
created: '2026-11-04T12:21:39Z'
assigned_bolt: 011-weighing-station-ui
implemented: true
---

# Story: 004-weigh-screen-actions

## User Story

**As an** operator wearing gloves
**I want** large OK · Confirm (F1), Re-tare (F2) and Quit (F4) keys, plus scan-to-verify, that behave exactly as the station rules say
**So that** I can work quickly by touch or keyboard and can't make an invalid confirmation

## Requirements

FR-4 AC3–4, FR-7 AC3–4, FR-13, FR-15 (UI) · NFR-8, NFR-11 · ui-analysis V2 keys (prototype L490–564, L810–822)

## Acceptance Criteria

- [ ] **Given** `canConfirm` false (93.4 g / 94.6 g / offline / wrong dyestuff), **When** shown, **Then** OK · Confirm is disabled; at 93.5 / 94.0 / 94.5 g it is enabled
- [ ] **Given** enabled, **When** OK is touched or F1 pressed, **Then** confirm is called; the rail row becomes "✓ 94.2", the next component activates, and "n of 5" increments
- [ ] **Given** an active component, **When** Re-tare or F2, **Then** re-tare is called and the readout returns to 0
- [ ] **Given** an active component, **When** Quit or F4, **Then** a confirmation prompt appears; on yes, quit is called and V1 shows the batch as WEIGHING
- [ ] **Given** the scanner wedge on V2, **When** DYE-4471 is scanned, **Then** "✓ verified"; with DYE-2204, "Wrong dyestuff — expected DYE-4471"
- [ ] **Given** the layout, **When** measured, **Then** the primary keys are ≥ 62 px high (≥ 15 mm) with F-key hints, as in the prototype
- [ ] **Given** a pending, non-next rail row, **When** touched, **Then** nothing changes

## UI/UX Impact

The V2 action keys and their states; Quit confirmation dialog; verified badge.

## API Dependencies

Confirm (004/006), re-tare (004/004), quit (004/007), verify scan (004/005).

## Test Expectations

- RTL: enabled/disabled matrix; F-key bindings; quit dialog; scan result messages.

## Technical Notes

- Disable the keys while a request is in flight (no double submit).
- F-keys are bound only on the active view.

## Dependencies

### Requires
- 006/003, 004/004–004/007

### Enables
- 006/005, 006/006

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Server rejects a confirm the UI thought was ok (422) | Show the message "Out of tolerance"; re-render from the latest evaluation |

## Out of Scope

- 21-key terminal mapping beyond F-keys (Could)
