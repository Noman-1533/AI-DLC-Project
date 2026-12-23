---
id: 012-batch-weighing-history-and-audit
unit: 004-weighing-session
intent: 001-assisted-weighing-station
status: complete
priority: must
created: '2026-11-04T12:21:39Z'
assigned_bolt: 014-weighing-session
implemented: true
---

# Story: 012-batch-weighing-history-and-audit

## User Story

**As a** supervisor or Lab/QA user
**I want** to retrieve a batch's complete weighing history and audit trail
**So that** every weighing can be traced to who did it, when, on which scale and from which lot

## Requirements

FR-19 AC2–AC4 · BR-11, BR-14, BR-19 · NFR-7 · WB-25 · A-09

## Acceptance Criteria

- [ ] **Given** a weighed B-24187, **When** the batch's weighing records are requested, **Then** `{ items: [...] }` with, per component: target, actual, tolerance snapshot, operator, scale, lot, container, tare, timestamp, result (and supervisor + reason when OVERRIDDEN)
- [ ] **Given** the session, **When** the audit trail is requested, **Then** events RETARE, ABANDON, OVERRIDE, OVERSHOOT, WRITE_BACK, TICKET each carry the operator (and supervisor where relevant) and a timestamp
- [ ] **Given** records and events, **When** any modification is attempted, **Then** it is impossible (no endpoint; insert-only)

## UI/UX Impact

None in the operator HMI (reporting is deferred). It is evidence for WB-25 via Swagger/curl.

## API Dependencies

Provides read endpoints for a batch's weighing records and audit events.

## Test Expectations

- Supertest after a full scripted batch: all fields present; event types complete.

## Technical Notes

- Audit is a single insert-only table with a typed payload.

## Dependencies

### Requires
- 004/004, 004/006, 004/007, 004/009, 004/011

### Enables
- WB-25 evidence

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Batch never weighed | `{ items: [] }` |

## Out of Scope

- Reporting UI and history screens (deferred)
