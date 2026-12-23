---
id: 008-end-to-end-batch-and-failure-scenarios
unit: 006-weighing-station-ui
intent: 001-assisted-weighing-station
status: complete
priority: must
created: '2026-11-04T12:21:39Z'
assigned_bolt: 017-weighing-station-ui
implemented: true
---

# Story: 008-end-to-end-batch-and-failure-scenarios

## User Story

**As a** product owner / trainer
**I want** automated end-to-end tests that run the complete B-24187 batch and every defined failure through the real UI, server and dummies
**So that** I have repeatable proof that the whole station works as specified

## Requirements

NFR-18 · FR-1–FR-21 end to end · D-13 · WB-29, WB-30 · AC-01–AC-14 (BRD)

## Acceptance Criteria

- [ ] **Given** a reset scenario, **When** the happy path runs, **Then** queue → B-24187 → 5 components weighed in order via the simulation (3 kg for the dyes, 32 kg for the auxiliaries) → V3 with total 35.322 kg → write-back CONFIRMED (exactly one posting) → ticket 201 with barcode B-24187 → Next batch shows WEIGHED
- [ ] **Given** Yellow RGB, **When** set-weight 93.4 / 93.5 / 94.0 / 94.5 / 94.6 g, **Then** Confirm is disabled / enabled / enabled / enabled / disabled
- [ ] **Given** an overshoot, **When** handled, **Then** the surplus panel appears; recovery by removal works; the override path records OVERRIDDEN
- [ ] **Given** each failure (scale offline, scanner offline, printer unavailable, OrgaTEX unavailable at the queue and at write-back), **When** injected, **Then** the D-13 behaviour is visible, and recovery works (write-back retry posts once)
- [ ] **Given** re-tare and quit, **When** used, **Then** the readout resets / the batch is resumable at the right component
- [ ] **Given** CI-style local run, **When** `npm run test:e2e`, **Then** all pass (WB-29/30 evidence)

## UI/UX Impact

None (verification).

## API Dependencies

All APIs, through the UI; `/api/_sim` for setup.

## Test Expectations

- This story *is* the Playwright suite (`playwright/*.e2e.ts`).

## Technical Notes

- Each spec begins with `/api/_sim/reset` for isolation. Assert on stable error codes and visible texts from the resource file.

## Dependencies

### Requires
- All 006 stories and their backend stories

### Enables
- WB-28/29/30 evidence; final demo

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Flaky timing on the ramp | Use set-weight for assertions; dispense only in the demo spec |

## Out of Scope

- Performance and load testing
