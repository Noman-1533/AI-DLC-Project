---
id: 004-scanner-status-and-scan-injection
unit: 002-device-integration
intent: 001-assisted-weighing-station
status: complete
priority: must
created: '2026-11-04T12:21:39Z'
assigned_bolt: 004-device-integration
implemented: true
---

# Story: 004-scanner-status-and-scan-injection

## User Story

**As a** trainer / tester
**I want** a Dummy Scanner whose status I can toggle and through which I can "scan" a code
**So that** scanning a batch or dyestuff and the scanner-offline behaviour can be demonstrated without hardware

## Requirements

DB-3 (server side), DB-6 (scanner) · supports FR-2 AC2, FR-4 AC3–4, FR-20 AC2 · IR-15, IR-18 · A-10

## Acceptance Criteria

- [ ] **Given** the scanner is online, **When** `GET` scanner status is called through `ScannerGateway`, **Then** it reports online
- [ ] **Given** `POST /api/_sim/scanner/scan {"code": "B-24187"}`, **When** the station UI is open, **Then** the UI receives the code exactly as a keyboard-wedge scan would deliver it (code + Enter); the listener is in 006
- [ ] **Given** `POST /api/_sim/scanner/fault {"offline": true}`, **When** status is read, **Then** offline; injected scans are refused with `503 SCANNER_UNAVAILABLE`
- [ ] **Given** the fault is cleared, **When** status is read, **Then** online

## UI/UX Impact

SCANNER dot in the strip. Scan-to-select on V1 and scan-to-verify on V2 (rendered by 006).

## API Dependencies

Provides scanner status, `/api/_sim/scanner/scan` and `/api/_sim/scanner/fault`.

## Test Expectations

- Supertest for status, scan and fault; a client test that an injected scan reaches the wedge listener.

## Technical Notes

- Delivery to the browser: the simulation panel injects the keystrokes into the page (wedge emulation), so production code sees only keyboard input, exactly like a real wedge scanner. The server endpoint records it for evidence and for the fault check.

## Dependencies

### Requires
- Platform foundation

### Enables
- 004/005, 004/013, 006/002, 006/004, 006/007

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Empty code | `400 VALIDATION_FAILED` |

## Out of Scope

- Serial-mode scanners
