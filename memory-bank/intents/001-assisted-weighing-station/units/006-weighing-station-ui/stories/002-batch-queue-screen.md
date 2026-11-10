---
id: 002-batch-queue-screen
unit: 006-weighing-station-ui
intent: 001-assisted-weighing-station
status: complete
priority: must
created: '2026-11-04T12:21:39Z'
assigned_bolt: 008-weighing-station-ui
implemented: true
---

# Story: 002-batch-queue-screen

## User Story

**As an** operator
**I want** a "Select batch" screen where I touch or scan a released batch to start weighing it
**So that** I can begin work quickly and can't start a batch that isn't released

## Requirements

FR-1, FR-2 (UI) · FR-20 AC2, AC4 · NFR-8, NFR-10 · ui-analysis V1 (prototype L448–487)

## Acceptance Criteria

- [ ] **Given** the queue API, **When** V1 renders, **Then** the table shows Batch, Order, Machine, Fabric / lot, Shade, Comp., Status for B-24187, B-24188, B-24190, B-24191 with status chips, matching the prototype layout, plus "Queue received from OrgaTEX at hh:mm"
- [ ] **Given** B-24187 RELEASED, **When** its row is touched, **Then** selection is called and V2 opens (the prototype's rows had no handler: DV)
- [ ] **Given** B-24187, **When** "B-24187" + Enter arrives from the scanner wedge, **Then** the same as touching the row
- [ ] **Given** B-24190 QUEUED, **When** touched, **Then** "Batch not released" is shown and V1 stays
- [ ] **Given** an unknown scanned code, **When** received, **Then** "Batch not found"
- [ ] **Given** OrgaTEX unavailable, **When** V1 loads, **Then** "OrgaTEX unavailable" with Retry; no stale rows presented as current
- [ ] **Given** the scanner offline, **When** on V1, **Then** touch selection still works

## UI/UX Impact

The full V1 view.

## API Dependencies

Station queue (003/001), selection (003/002), session start (004/001).

## Test Expectations

- RTL with a mocked API client: rows, the blocked row, error states, the scan path.

## Technical Notes

- The wedge listener is a shared hook (`useScannerInput`): buffered keystrokes ending in Enter, distinguished from typing by timing.

## Dependencies

### Requires
- 006/001, 003/001, 003/002, 002/004

### Enables
- 006/003

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| A WEIGHING batch | Row shows WEIGHING and is touchable (resume) |
| Empty queue | "No batches released for STN-01" |

## Out of Scope

- Queue filters
