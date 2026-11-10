---
id: 013-station-status-aggregation
unit: 004-weighing-session
intent: 001-assisted-weighing-station
status: complete
priority: must
created: '2026-11-04T12:21:39Z'
assigned_bolt: 007-weighing-session
implemented: true
---

# Story: 013-station-status-aggregation

## User Story

**As an** operator
**I want** one up-to-date view of the health of both scales, the scanner, the printer and OrgaTEX
**So that** I immediately know when something is wrong and why an action is blocked

## Requirements

FR-20 (server side) · D-13 · IR-13, IR-18

## Acceptance Criteria

- [ ] **Given** all devices healthy, **When** station status is requested, **Then** `{ scale3kg, scale32kg, scanner, printer, orgatex }` all online, each with `checkedAt`
- [ ] **Given** a fault on any one of them, **When** requested, **Then** only that entry is offline, with its error code (`SCALE_UNAVAILABLE`, `SCANNER_UNAVAILABLE`, `PRINTER_UNAVAILABLE`, `ORGATEX_UNAVAILABLE`), within ≤ 2 s for the scales
- [ ] **Given** one gateway hangs, **When** requested, **Then** the response still returns within a bounded time with that entry offline (a per-check timeout)

## UI/UX Impact

Feeds the status strip on every view (006/001).

## API Dependencies

Consumes the status calls of all four gateways. Provides the station status endpoint (polled by 006).

## Test Expectations

- Application tests with mocked gateways: each combination; a timeout path.
- Supertest with fault switches.

## Technical Notes

- Read-only aggregation; no unit dependency on 005's domain, only `PRINTER_GATEWAY`.

## Dependencies

### Requires
- 002/003, 002/004, 001/003; `PRINTER_GATEWAY` (005/002)

### Enables
- 006/001, 006/008

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Printer gateway not yet built | Bound to a stub reporting "unknown" until 005 is delivered |

## Out of Scope

- Historical uptime
