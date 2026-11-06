---
id: 003-simulate-orgatex-outage-and-reset
unit: 001-orgatex-integration
intent: 001-assisted-weighing-station
status: complete
priority: must
created: '2026-11-04T12:21:39Z'
assigned_bolt: 002-orgatex-integration
implemented: true
---

# Story: 003-simulate-orgatex-outage-and-reset

## User Story

**As a** trainer / tester
**I want** to make the Dummy OrgaTEX unavailable, restore it, and reset the training scenario
**So that** I can demonstrate and test the defined OrgaTEX failure behaviour, and repeat the demo from a clean state

## Requirements

DB-6 (OrgaTEX), DB-2 (training reset) · supports FR-20 AC4–AC5 · D-13

## Acceptance Criteria

- [ ] **Given** the fault is off, **When** `POST /api/_sim/orgatex/fault {"unavailable": true}` is called, **Then** every Dummy OrgaTEX endpoint returns `503 ORGATEX_UNAVAILABLE`, and the gateway raises `ORGATEX_UNAVAILABLE`
- [ ] **Given** the fault is on, **When** it is cleared, **Then** the endpoints work again with their data intact
- [ ] **Given** a played scenario, **When** `POST /api/_sim/reset` is called, **Then** the OrgaTEX data returns to the seed (B-24187 RELEASED, no postings)
- [ ] **Given** production-path WeighingMS code, **When** it is checked, **Then** it never calls `/api/_sim` (architecture test)

## UI/UX Impact

Triggered from the training simulation panel (006/007). Visible effects: the ORGATEX strip dot, "OrgaTEX unavailable" on the queue, "PENDING" on V3.

## API Dependencies

Provides `/api/_sim/orgatex/fault`, and the OrgaTEX part of `/api/_sim/reset`.

## Test Expectations

- Supertest: fault on → 503 on all endpoints; fault off → 200; reset restores the seed.
- Reused by the WB-30 failure tests.

## Technical Notes

- Fault state is in memory. Reset reloads the same JSON seed.

## Dependencies

### Requires
- 001-serve-batches-and-recipes, 002-accept-consumption-write-back

### Enables
- 004/011, 006/002, 006/008

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Reset while a session is active | The global reset also clears WeighingMS sessions (004) so the state stays consistent |

## Out of Scope

- Latency or partial-failure simulation (not required)
