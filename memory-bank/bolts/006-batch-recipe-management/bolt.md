---
id: 006-batch-recipe-management
unit: 003-batch-recipe-management
intent: 001-assisted-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 001-view-station-batch-queue
  - 002-select-released-batch
  - 003-load-recipe-with-lot-and-container
created: '2026-11-04T12:38:32Z'
started: '2026-11-10T10:58:50Z'
completed: '2026-11-10T11:15:21Z'
current_stage: null
stages_completed:
  - name: plan
    completed: '2026-11-10T11:00:27Z'
    artifact: implementation-plan.md
  - name: implement
    completed: '2026-11-10T11:12:18Z'
    artifact: implementation-walkthrough.md
  - name: test
    completed: '2026-11-10T11:15:20Z'
    artifact: test-walkthrough.md
requires_bolts:
  - 002-orgatex-integration
enables_bolts:
  - 007-weighing-session
  - 008-weighing-station-ui
requires_units:
  - 001-orgatex-integration
blocks: true
complexity:
  avg_complexity: 2
  avg_uncertainty: 1
  max_dependencies: 2
  testing_scope: 2
---

# Bolt: 006-batch-recipe-management

## Overview

Station batch queue, selection and recipe

**Workbook steps served**: WB-19 (server side)

## Objective

Deliver the WeighingMS station API for the queue (selectable/resumable flags, receivedAt), batch selection (RELEASED only, sets WEIGHING via gateway, `409 BATCH_NOT_RELEASED`, `404`), and the station recipe merged with lots and the WeighingMS container + tare master.

## Stories Included

- **001-view-station-batch-queue**: to see the batch queue for my station, with each batch's status and whether I can start it (Must)
- **002-select-released-batch**: to select a released batch by touching it or scanning its barcode, and be refused if it is not released (Must)
- **003-load-recipe-with-lot-and-container**: the selected batch's recipe loaded with every component's target, tolerance, lot and container (Must)

## Bolt Type

**Type**: Simple Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/simple-construction-bolt.md`

## Stages

- [ ] **1. Plan**: Pending → implementation-plan.md
- [ ] **2. Implement**: Pending → source code + implementation-walkthrough.md
- [ ] **3. Test**: Pending → test-walkthrough.md

Human validation checkpoint after the Plan stage and after Test (Workbook Checkpoint 5 pattern).

## Dependencies

### Requires
- 002-orgatex-integration

### Requires Units
- 001-orgatex-integration

### Enables
- 007-weighing-session
- 008-weighing-station-ui

## Expected Outcome

- Queue shows the 4 seeded batches with correct flags
- Selecting B-24190 → 409; B-24187 → WEIGHING
- B-24187 recipe = scenario table incl. lots, containers, tares; ≤ 3 s

## Test Expectations

- Jest with mocked `OrgatexGateway`: selection rule per status, merge logic
- Supertest end-to-end through the real dummy: 200/404/409/503; NFR-2 timing

## Success Criteria

- [ ] All included stories implemented and their acceptance criteria met
- [ ] Tests passing; `npm run check` green
- [ ] Coverage targets respected (domain 100% branches, server ≥ 80%)
- [ ] Human review complete
- [ ] Commits follow `feat(006-batch-recipe-management): ...`
