---
id: 001-station-shell-and-status-strip
unit: 006-weighing-station-ui
intent: 001-assisted-weighing-station
status: complete
priority: must
created: '2026-11-04T12:21:39Z'
assigned_bolt: 008-weighing-station-ui
implemented: true
---

# Story: 001-station-shell-and-status-strip

## User Story

**As an** operator
**I want** the station screen to always show who I am, which station and batch I am on, the time, and the live health of every device
**So that** I always have my bearings and see problems the moment they happen

## Requirements

FR-20 (UI) · FR-19 AC1 · FR-2 (top bar) · NFR-10, NFR-16 · ui-analysis S1 device frame, S2 top bar, S3 status strip (prototype L618–627)

## Acceptance Criteria

- [ ] **Given** the app loads, **When** rendered, **Then** the always-dark HMI device frame, top bar (station STN-01, operator "R. Karim · Shift A", live clock) and status strip reproduce the prototype's layout, colours and labels
- [ ] **Given** a batch is active, **When** rendered, **Then** the top bar shows "BATCH B-24187 · ORDER SO-9931 · MACHINE JET-04"
- [ ] **Given** station status (004/013), **When** polled, **Then** the strip shows SCALE 3 kg, SCALE 32 kg, SCANNER, PRINTER, ORGATEX dots, green/red, and turns red within ≤ 2 s of a scale fault
- [ ] **Given** the operator picker at start-up, **When** an operator is chosen, **Then** it is shown in the top bar for the session
- [ ] **Given** the source, **When** inspected, **Then** every operator-facing string comes from the English resource file, and all data comes through `client/src/api/` (the only `fetch`)

## UI/UX Impact

Creates the persistent frame for V1–V3 (S1, S2, S3). The prototype's demo control bar (S0) and notes and pins (S4) are **not** part of the product. S0 is replaced by the simulation panel (006/007).

## API Dependencies

Station status endpoint (004/013), operator list and session start (004/001), batch header (003/002).

## Test Expectations

- RTL: strip renders each status combination; the top bar with and without a batch.
- A lint/architecture check: no `fetch` outside `client/src/api/`.

## Technical Notes

- CSS tokens copied from the prototype's visual values (colours, 62 px keys, 52 px readout), not its JS (WB-20).
- The clock is real (the prototype's was fake: DV).

## Dependencies

### Requires
- 004/013, 004/001

### Enables
- All other 006 stories

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Status endpoint unreachable | All dots grey "unknown", plus a banner "Station server not reachable" |

## Out of Scope

- Multi-language (English only)
