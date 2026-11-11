---
id: 007-training-simulation-panel
unit: 006-weighing-station-ui
intent: 001-assisted-weighing-station
status: complete
priority: must
created: '2026-11-04T12:21:39Z'
assigned_bolt: 009-weighing-station-ui
implemented: true
---

# Story: 007-training-simulation-panel

## User Story

**As a** trainer
**I want** a clearly separate simulation panel to dispense, overshoot, set exact weights, remove material, scan codes, inject faults and reset
**So that** I can run the whole demo and every failure scenario from the browser

## Requirements

DB-7, DB-3 (wedge injection) · drives DB-4, DB-6, DB-2 reset · replaces the prototype demo bar (S0)

## Acceptance Criteria

- [ ] **Given** the station UI, **When** the panel is shown, **Then** it sits visibly outside the HMI device frame, is labelled "TRAINING SIMULATION", and can be hidden (remembered per browser)
- [ ] **Given** an active component, **When** "Simulate dispense" or "Simulate overshoot" is pressed, **Then** the corresponding `/api/_sim` call is made for the active scale and the readout follows
- [ ] **Given** "Set weight" with a value (e.g. 93.4 g), **When** applied, **Then** the scale reads exactly that
- [ ] **Given** "Scan" with a code, **When** pressed, **Then** the code is typed into the page as wedge keystrokes + Enter
- [ ] **Given** the fault toggles (scale 3 kg, scale 32 kg, scanner, printer, OrgaTEX), **When** toggled, **Then** the fault is applied and the strip reflects it
- [ ] **Given** "Reset scenario", **When** pressed, **Then** the whole training scenario returns to the seed
- [ ] **Given** the HMI components, **When** inspected, **Then** none of them call `/api/_sim` (only the panel does)

## UI/UX Impact

New training-only region (replaces S0).

## API Dependencies

All `/api/_sim/...` endpoints (001/003, 002/002, 002/003, 002/004, 005/002).

## Test Expectations

- RTL: each control calls the right endpoint (mocked); used heavily by Playwright (006/008).

## Technical Notes

- Feature folder `features/simulation`; can be disabled by build-time configuration.

## Dependencies

### Requires
- 006/001, the `/api/_sim` stories

### Enables
- 006/008

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Simulate dispense with no active component | Disabled |

## Out of Scope

- Scripted demo playback
