---
id: 002-accept-consumption-write-back
unit: 001-orgatex-integration
intent: 001-assisted-weighing-station
status: complete
priority: must
created: '2026-11-04T12:21:39Z'
assigned_bolt: 002-orgatex-integration
implemented: true
---

# Story: 002-accept-consumption-write-back

## User Story

**As a** WeighingMS station (system user)
**I want** the Dummy OrgaTEX to accept the batch status change to WEIGHING, and an idempotent consumption posting that marks the batch WEIGHED
**So that** completed weighings reach the system of record exactly once

## Requirements

FR-17 (contract, idempotency, storage) · FR-2 AC5 (status → WEIGHING) · DB-1 · NFR-5 · IR-05, IR-06, IR-08 · A-02 · U-06

## Acceptance Criteria

- [ ] **Given** B-24187 is RELEASED, **When** WeighingMS sets it to WEIGHING through the gateway, **Then** `GET /api/batches` shows it as WEIGHING
- [ ] **Given** a valid body with 5 lines (component seq, dyestuff code, lot, `targetMg`, `actualMg`, `uom`, scaleId, result), plus sessionId, operator, completedAt and an `Idempotency-Key`, **When** `POST /api/batches/B-24187/consumption` is called, **Then** `200` with a receipt (postingId, receivedAt); the posting is stored and the batch becomes WEIGHED
- [ ] **Given** the same request with the same key, **When** it is replayed, **Then** the original receipt is returned and no second posting exists
- [ ] **Given** no `Idempotency-Key`, **When** posted, **Then** `400 VALIDATION_FAILED`
- [ ] **Given** a stored posting, **When** it is read through the training read endpoint, **Then** its lines are returned (WB-26 evidence)

## UI/UX Impact

None directly. It enables "Written to OrgaTEX · CONFIRMED hh:mm:ss" on V3 (through 004).

## API Dependencies

Provides `POST /api/batches/:batchId/consumption`, the WEIGHING status mechanism (U-06, settled in this story's bolt) and a training read of postings.

## Test Expectations

- Supertest: 200; a replay returns an identical body; 400 without a key; 404 for an unknown batch.
- DB assertion: exactly one posting row after a replay.

## Technical Notes

- Unique constraint on (batchId, idempotencyKey).
- Training contract only, with no claim about the real OrgaTEX (A-02).

## Dependencies

### Requires
- 001-serve-batches-and-recipes

### Enables
- 004/011-write-back-consumption-with-retry

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Same key, different body | `409 IDEMPOTENCY_CONFLICT`; nothing stored |
| Posting for a QUEUED batch | `409 BATCH_NOT_RELEASED` |

## Out of Scope

- Deciding when to post (004)
