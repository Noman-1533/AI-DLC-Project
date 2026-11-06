---
id: 001-read-live-weight-and-tare
unit: 002-device-integration
intent: 001-assisted-weighing-station
status: complete
priority: must
created: '2026-11-04T12:21:39Z'
assigned_bolt: 003-device-integration
implemented: true
---

# Story: 001-read-live-weight-and-tare

## User Story

**As a** WeighingMS station (system user)
**I want** to list the station's scales, read each scale's current net weight with a stable flag, and tare it
**So that** the operator always sees the real (simulated) weight on the correct scale

## Requirements

FR-9 · DB-4 (read and tare) · supports FR-7, FR-8 · NFR-1, NFR-6 · IR-10, IR-11, IR-12, IR-14 · A-05

## Acceptance Criteria

- [ ] **Given** the seed, **When** `GET /api/scales` is called, **Then** `{ items: [scale-3kg (precision, capacity 3 kg), scale-32kg (floor, capacity 32 kg)] }` with resolution
- [ ] **Given** scale-3kg holds 94.2 g net, **When** `GET /api/scales/scale-3kg/weight` is called, **Then** `{ scaleId, weightMg: 94200, isStable, timestamp }`
- [ ] **Given** a container on the scale, **When** `POST /api/scales/scale-3kg/tare` is called, **Then** `200` and the next net reading is 0 mg
- [ ] **Given** both scales, **When** each is read, **Then** they are independent (IR-14)
- [ ] **Given** ~10 Hz polling, **When** measured locally, **Then** the endpoint's p95 is well under 100 ms (NFR-1 budget)
- [ ] **Given** WeighingMS needs a reading, **When** it reads, **Then** it uses `ScaleGateway` → `DummyScaleAdapter` over HTTP (SC-1)

## UI/UX Impact

The source of "Weighed now" and the bar on V2, and of the SCALE 3 kg / 32 kg strip status.

## API Dependencies

Provides `GET /api/scales`, `GET /api/scales/:scaleId/status`, `GET /api/scales/:scaleId/weight`, `POST /api/scales/:scaleId/tare`.

## Test Expectations

- Supertest per endpoint; unknown scale → `404 SCALE_NOT_FOUND`.
- Unit tests on net = gross − tare in integer mg.

## Technical Notes

- In-memory scale state; clock injected for deterministic tests.

## Dependencies

### Requires
- Platform foundation

### Enables
- 002/002, 002/003, 004/002, 004/003, 004/004

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Net weight negative (container lifted after tare) | Reported as is (e.g. −214000 mg); the rule is in 004 (U-09) |
| Weight above capacity | Reported with an `isOverCapacity` flag; 004 blocks confirmation |

## Out of Scope

- Simulation controls (002/002); offline detection (002/003)
