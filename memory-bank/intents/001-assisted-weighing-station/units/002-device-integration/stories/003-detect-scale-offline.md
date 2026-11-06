---
id: 003-detect-scale-offline
unit: 002-device-integration
intent: 001-assisted-weighing-station
status: complete
priority: must
created: '2026-11-04T12:21:39Z'
assigned_bolt: 004-device-integration
implemented: true
---

# Story: 003-detect-scale-offline

## User Story

**As an** operator
**I want** the station to know within 2 seconds when a scale stops reporting, and when it comes back
**So that** I can never confirm a weight from a disconnected scale

## Requirements

FR-9, FR-20 AC1 (detection part) · DB-6 (scales) · D-13 · IR-13 · NFR-1

## Acceptance Criteria

- [ ] **Given** scale-3kg online, **When** `POST /api/_sim/scales/scale-3kg/fault {"offline": true}` is called, **Then** the dummy endpoints for that scale return `503 SCALE_UNAVAILABLE` and status reports offline
- [ ] **Given** the fault, **When** WeighingMS reads through `ScaleGateway`, **Then** it raises `SCALE_UNAVAILABLE` and the scale is reported offline within ≤ 2 s
- [ ] **Given** readings that stop updating (stale > 2 s), **When** they are read, **Then** the scale is treated as offline
- [ ] **Given** scale-3kg offline, **When** scale-32kg is read, **Then** it is unaffected
- [ ] **Given** the fault cleared, **When** read, **Then** it is online again and the previous simulated weight is intact

## UI/UX Impact

Enables the strip dot turning red and "SCALE OFFLINE" in the readout (006/001, 006/003).

## API Dependencies

Provides `/api/_sim/scales/:scaleId/fault`; `GET /api/scales/:scaleId/status` reflects it.

## Test Expectations

- Adapter unit test with a fake clock: stale at 2001 ms → offline.
- Supertest: fault → 503; restore → 200.

## Technical Notes

- Staleness is judged in the adapter (as a real indicator adapter would), not only by the dummy.

## Dependencies

### Requires
- 001-read-live-weight-and-tare

### Enables
- 004/006 (confirm blocked offline), 004/013, 006/003, 006/008

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Flapping (offline/online quickly) | Each change is reflected; no confirmation while offline |

## Out of Scope

- Reconnection back-off for real hardware
