---
id: 003-weigh-screen-live-readout
unit: 006-weighing-station-ui
intent: 001-assisted-weighing-station
status: complete
priority: must
created: '2026-11-04T12:21:39Z'
assigned_bolt: 009-weighing-station-ui
implemented: true
---

# Story: 003-weigh-screen-live-readout

## User Story

**As an** operator
**I want** a weigh screen showing the active component, its scale, a large live readout with a coloured bar, and what is still to weigh
**So that** I can dispense accurately by watching one screen

## Requirements

FR-3, FR-4 AC1–2, FR-5, FR-6, FR-7 AC1–2, FR-8, FR-9, FR-10, FR-11, FR-12 (UI) · FR-20 AC1 · NFR-1, NFR-9, NFR-10 · ui-analysis V2 (prototype L490–564)

## Acceptance Criteria

- [ ] **Given** an active session, **When** V2 renders, **Then** the recipe rail ("Recipe · Teal 4C", "B-24187", "0 of 5 components weighed"; rows with swatch, name, `{code} · {scale}`, target, state), the header (name; "DYE-4471 · LOT 2026-0387 · CONTAINER C-12 · TARE 214.0 g"), the scale badge "Scale selected · 3 kg precision · automatic", and the readout/target/remaining/tolerance tiles match the prototype
- [ ] **Given** the dummy weight changes, **When** polling at ~10 Hz, **Then** the ≈ 52 px readout, bar fill, target line, tolerance band and status line update with ≤ 200 ms lag, coloured by the server's zone (under neutral / near amber / ok green / over red)
- [ ] **Given** Yellow RGB at 60.0 g, **When** shown, **Then** "Still to weigh 34.0 g" and "DISPENSE — 34.0 g REMAINING"; caption "0 … TOLERANCE ±0.5 g (93.5 – 94.5) … 125.3 g"
- [ ] **Given** progression to Sodium Sulphate, **When** shown, **Then** the badge says 32 kg floor, units are kg (3 dp), and polling switches to scale-32kg
- [ ] **Given** the scale offline, **When** shown, **Then** the readout shows "SCALE OFFLINE" and Confirm is disabled; on recovery the live weight returns with the component intact
- [ ] **Given** the source, **When** inspected, **Then** no weight is generated client-side and no zone/tolerance rule exists in the UI (it renders the server evaluation)

## UI/UX Impact

The main V2 view (everything except the action-key behaviours, surplus panel and override).

## API Dependencies

Session view and live evaluation (004/001–004/003), recipe (003/003).

## Test Expectations

- RTL: each zone renders the right colours and text; offline state; kg formatting.
- A polling hook test with fake timers.

## Technical Notes

- `useLiveWeight` hook: sequential polling (no overlapping requests), stops when the view unmounts.
- The client only converts mg to a display unit (NFR-6).

## Dependencies

### Requires
- 006/002, 004/003, 002/003

### Enables
- 006/004, 006/005

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Negative reading | Shown as negative (e.g. "−214.0 g"); Confirm disabled (U-09) |
| Slow response > 100 ms | The next poll waits; no request pile-up |

## Out of Scope

- Action keys (006/004)
