---
id: 011-write-back-consumption-with-retry
unit: 004-weighing-session
intent: 001-assisted-weighing-station
status: complete
priority: must
created: '2026-11-04T12:21:39Z'
assigned_bolt: 014-weighing-session
implemented: true
---

# Story: 011-write-back-consumption-with-retry

## User Story

**As a** dyehouse (Lab/QA, store)
**I want** the actual consumption of a completed batch written back to OrgaTEX exactly once, even if OrgaTEX is temporarily down
**So that** OrgaTEX stock and batch records are correct without double counting

## Requirements

FR-17 (orchestration) · FR-20 AC5 · FR-5 AC3 · D-13 · NFR-5 · IR-05, IR-08, IR-09

## Acceptance Criteria

- [ ] **Given** B-24187 complete, **When** the write-back runs, **Then** exactly one `POST /api/batches/B-24187/consumption` with 5 lines (component, code, lot, target, actual, unit, scale, result) + session, operator, completedAt and a stable `Idempotency-Key` (= the session's key) → `200`; the session's write-back becomes CONFIRMED with the server time; the batch is WEIGHED
- [ ] **Given** OrgaTEX unavailable, **When** the write-back runs, **Then** the batch stays complete locally; write-back PENDING; the failure is logged with diagnostic detail (IR-09)
- [ ] **Given** PENDING and OrgaTEX restored, **When** Retry is requested, **Then** the same key is used; one posting exists in the dummy; CONFIRMED
- [ ] **Given** an ambiguous failure (timeout after the dummy stored it), **When** retried, **Then** the dummy returns the original receipt; still one posting
- [ ] **Given** every attempt, **When** made, **Then** a WRITE_BACK audit event (attempt, outcome)

## UI/UX Impact

V3 "Written to OrgaTEX · CONFIRMED hh:mm:ss" or "PENDING" + Retry (006/006).

## API Dependencies

Consumes `OrgatexGateway.postConsumption`. Provides the write-back retry action and status.

## Test Expectations

- Application tests with a mocked gateway: success, failure → PENDING, retry → CONFIRMED.
- Supertest with the real dummy + fault switch: exactly one posting after fail + retry (WB-26, WB-30).

## Technical Notes

- The key is generated at completion and persisted before the first attempt.
- No automatic background retry in this release (manual Retry, D-13); may be added later.

## Dependencies

### Requires
- 004/010, 001/002, 001/003

### Enables
- 006/006, 006/008

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Restart while PENDING | Still PENDING after restart; Retry works |

## Out of Scope

- Offline queue with automatic sync (deferred)
