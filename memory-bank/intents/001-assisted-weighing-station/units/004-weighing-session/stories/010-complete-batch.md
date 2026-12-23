---
id: 010-complete-batch
unit: 004-weighing-session
intent: 001-assisted-weighing-station
status: complete
priority: must
created: '2026-11-04T12:21:39Z'
assigned_bolt: 014-weighing-session
implemented: true
---

# Story: 010-complete-batch

## User Story

**As an** operator
**I want** the batch to complete automatically when the last component is confirmed, with a summary of what was dispensed
**So that** I know the batch is done and correct before printing the ticket

## Requirements

FR-16 · WB-23, WB-26, WB-30

## Acceptance Criteria

- [ ] **Given** 4 confirmed components, **When** the 5th is confirmed, **Then** the session becomes COMPLETE with completedAt, and the write-back is triggered (004/011)
- [ ] **Given** the prototype's actuals (1241.5 g, 385.4 g, 94.2 g, 23.980 kg, 9.621 kg), **When** summarised, **Then** total dispensed = 35.322 kg (35322100 mg → 3 dp kg display)
- [ ] **Given** fewer than 5 confirmed, **When** completion is requested, **Then** `409 BATCH_INCOMPLETE`; nothing changes
- [ ] **Given** any OVERRIDDEN record, **When** summarised, **Then** "All within tolerance: NO"; otherwise YES
- [ ] **Given** the summary, **When** returned, **Then** it includes components weighed (5 of 5), elapsed (start → completion), operator, and write-back status/time

## UI/UX Impact

V3 "Batch B-24187 weighed" summary (006/006).

## API Dependencies

Provides the completion summary endpoint; completion is triggered inside the last confirm.

## Test Expectations

- Domain tests: complete only when all are confirmed; sum in mg; overridden flag.
- Supertest: 409 incomplete; total 35.322 kg.

## Technical Notes

- Completion is local and durable before any write-back attempt (D-13).

## Dependencies

### Requires
- 004/007

### Enables
- 004/011, 005/001, 006/006

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Completion requested twice | Idempotent: the same summary |

## Out of Scope

- The write-back itself (004/011)
