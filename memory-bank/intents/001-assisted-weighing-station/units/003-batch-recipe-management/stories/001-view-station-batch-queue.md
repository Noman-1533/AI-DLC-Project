---
id: 001-view-station-batch-queue
unit: 003-batch-recipe-management
intent: 001-assisted-weighing-station
status: complete
priority: must
created: '2026-11-04T12:21:39Z'
assigned_bolt: 006-batch-recipe-management
implemented: true
---

# Story: 001-view-station-batch-queue

## User Story

**As an** operator
**I want** to see the batch queue for my station, with each batch's status and whether I can start it
**So that** I know which batch to weigh next

## Requirements

FR-1 · D-04 · A-01 · Rule 5 (no hard-coded data)

## Acceptance Criteria

- [ ] **Given** the seed, **When** the station queue is requested, **Then** it returns B-24187, B-24188, B-24190, B-24191 with batch, order, machine, fabric/lot, shade, component count and status (e.g. B-24187 · SO-9931 · JET-04 · 100% CTN knit · 480 kg · Teal 4C · 5 · RELEASED)
- [ ] **Given** the statuses, **When** mapped, **Then** RELEASED → `isSelectable`; WEIGHING → `isResumable`; QUEUED, WEIGHED, CANCELLED → neither
- [ ] **Given** a successful fetch, **When** returned, **Then** it includes `receivedAt` ("Queue received from OrgaTEX at hh:mm")
- [ ] **Given** OrgaTEX unavailable, **When** the queue is requested, **Then** `503 ORGATEX_UNAVAILABLE`; no stale data is presented as current (FR-20 AC4)

## UI/UX Impact

V1 queue table, status chips, received-at line (rendered in 006/002).

## API Dependencies

Consumes `OrgatexGateway.listBatches`. Provides the WeighingMS station queue endpoint (path fixed in Construction).

## Test Expectations

- Jest with a mocked gateway: mapping and flags for every status.
- Supertest: end to end through the real dummy; 503 under the OrgaTEX fault.

## Technical Notes

- No cache that outlives the request.

## Dependencies

### Requires
- 001/001-serve-batches-and-recipes

### Enables
- 003/002, 006/002

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Empty queue | `{ items: [] }`; the UI shows "No batches released" |

## Out of Scope

- Filtering and sorting beyond OrgaTEX order
