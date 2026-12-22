---
id: 005-verify-dyestuff-by-scan
unit: 004-weighing-session
intent: 001-assisted-weighing-station
status: complete
priority: should
created: '2026-11-04T12:21:39Z'
assigned_bolt: 010-weighing-session
implemented: true
---

# Story: 005-verify-dyestuff-by-scan

## User Story

**As an** operator
**I want** to scan the dyestuff container's code and be told whether it is the right dyestuff
**So that** I never weigh the wrong dyestuff into a batch

## Requirements

FR-4 AC3–AC4 (Should) · FR-4 AC1–AC2 identification data (Must, delivered via the session view) · D-09, D-11 · BR-10 · A-10

## Acceptance Criteria

- [ ] **Given** Yellow RGB active, **When** DYE-4471 is scanned, **Then** the component is marked verified ("✓ verified") and a SCAN_VERIFIED audit event is written
- [ ] **Given** Yellow RGB active, **When** DYE-2204 is scanned, **Then** the response is "Wrong dyestuff — expected DYE-4471"; `canConfirm` stays false until the correct code is scanned
- [ ] **Given** a mismatch, **When** confirm is attempted through the API, **Then** `409 IDENTITY_NOT_VERIFIED`
- [ ] **Given** verification is configured as optional (Should), **When** no scan happens, **Then** confirmation is governed by tolerance only; a *mismatch* always blocks
- [ ] **Given** the session view, **When** returned, **Then** it exposes name, code, colour, lot, container, tare and scale for the active component (FR-4 AC1–2)

## UI/UX Impact

"✓ verified" badge / "Wrong dyestuff" warning on the V2 header.

## API Dependencies

Provides the session verify-scan action. Codes arrive from the wedge listener in 006.

## Test Expectations

- Domain tests: match / mismatch / unscanned states.

## Technical Notes

- Whether a scan is mandatory is station configuration (default: optional, a mismatch blocks), per D-09 "Should".

## Dependencies

### Requires
- 004/001, 002/004

### Enables
- 006/004

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Batch barcode scanned on V2 | Ignored with "Scan the dyestuff code" |

## Out of Scope

- Lot barcode capture (deferred)
