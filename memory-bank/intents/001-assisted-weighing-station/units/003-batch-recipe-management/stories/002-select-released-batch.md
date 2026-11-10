---
id: 002-select-released-batch
unit: 003-batch-recipe-management
intent: 001-assisted-weighing-station
status: complete
priority: must
created: '2026-11-04T12:21:39Z'
assigned_bolt: 006-batch-recipe-management
implemented: true
---

# Story: 002-select-released-batch

## User Story

**As an** operator
**I want** to select a released batch by touching it or scanning its barcode, and be refused if it is not released
**So that** I only ever weigh batches that OrgaTEX has released for my station

## Requirements

FR-2 · D-04 · BR-02, BR-03 · A-01, A-10

## Acceptance Criteria

- [ ] **Given** B-24187 RELEASED, **When** it is selected, **Then** WeighingMS reads `GET /api/batches/B-24187` and the recipe, sets it WEIGHING through the gateway, and returns the batch header for the top bar ("BATCH B-24187 · ORDER SO-9931 · MACHINE JET-04"), ready for 004 to start the session
- [ ] **Given** B-24190 QUEUED, **When** it is selected, **Then** `409 BATCH_NOT_RELEASED` ("Batch not released"); no status change, no session
- [ ] **Given** an unknown id (e.g. a mis-scan), **When** it is selected, **Then** `404 BATCH_NOT_FOUND` ("Batch not found")
- [ ] **Given** B-24187 WEIGHING, **When** it is selected again, **Then** it is accepted as a resume (no status change)
- [ ] **Given** selection succeeded, **When** the queue is refreshed, **Then** B-24187 shows WEIGHING

## UI/UX Impact

V1 row touch / scan → V2 opens; error toasts "Batch not released" and "Batch not found" (006/002).

## API Dependencies

Consumes `OrgatexGateway.getBatch`, `getRecipe`, `setStatus`. Provides the station selection endpoint.

## Test Expectations

- Jest: the selection rule for each status (100% branches).
- Supertest: 200 / 409 / 404 / 503.

## Technical Notes

- Selection by scan and by touch use the same endpoint; the scan only supplies the id.

## Dependencies

### Requires
- 003/001, 001/002 (status mechanism)

### Enables
- 004/001-start-or-resume-session

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| WEIGHED batch selected | `409 BATCH_NOT_RELEASED` |
| Two quick selections | The second is idempotent (already WEIGHING → resume) |

## Out of Scope

- Session creation (004/001)
