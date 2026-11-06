---
id: 002-orgatex-integration
unit: 001-orgatex-integration
intent: 001-assisted-weighing-station
type: simple-construction-bolt
status: in-progress
stories: [002-accept-consumption-write-back, 003-simulate-orgatex-outage-and-reset]
created: 2026-11-04T12:38:32Z
started: 2026-11-05T12:34:25Z
completed: null
current_stage: test
stages_completed:
  - name: plan
    completed: 2026-11-05T12:37:00Z
    artifact: implementation-plan.md
  - name: implement
    completed: 2026-11-06T06:03:12Z
    artifact: implementation-walkthrough.md

requires_bolts: [001-orgatex-integration]
enables_bolts: [006-batch-recipe-management, 014-weighing-session]
requires_units: []
blocks: true

complexity:
  avg_complexity: 2
  avg_uncertainty: 2
  max_dependencies: 1
  testing_scope: 2
---

# Bolt: 002-orgatex-integration

## Overview

Dummy OrgaTEX write side: status, idempotent consumption, fault + reset

**Workbook steps served**: WB-16, WB-18 (write-back contract), WB-30 prep

## Objective

Complete the Dummy OrgaTEX contract: WEIGHING status mechanism (settle U-06), `POST /api/batches/:batchId/consumption` with mandatory `Idempotency-Key`, stored postings + training read, `/api/_sim/orgatex/fault` and the scenario reset `/api/_sim/reset`.

## Stories Included

- **002-accept-consumption-write-back**: the Dummy OrgaTEX to accept the batch status change to WEIGHING, and an idempotent consumption posting that marks the batch WEIGHED (Must)
- **003-simulate-orgatex-outage-and-reset**: to make the Dummy OrgaTEX unavailable, restore it, and reset the training scenario (Must)

## Bolt Type

**Type**: Simple Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/simple-construction-bolt.md`

## Stages

- ✅ **1. Plan**: Complete (approved 2026-11-05T12:37:00Z, Checkpoint 5) → implementation-plan.md
- ✅ **2. Implement**: Complete (approved 2026-11-06T06:03:12Z) → source code + implementation-walkthrough.md
- ⏳ **3. Test**: In progress → test-walkthrough.md

Human validation checkpoint after the Plan stage and after Test (Workbook Checkpoint 5 pattern).

## Dependencies

### Requires
- 001-orgatex-integration

### Enables
- 006-batch-recipe-management
- 014-weighing-session

## Expected Outcome

- Consumption posting returns 200; replay with same key returns the original receipt, one row stored
- OrgaTEX fault switch makes every dummy endpoint return `503 ORGATEX_UNAVAILABLE`
- Reset restores the seed; architecture test proves production code never calls `/api/_sim`
- U-06 decision recorded

## Test Expectations

- Supertest: 200, replay identical, 400 without key, 409 key conflict, 404 unknown batch
- Supertest: fault on/off, reset
- Architecture test: no `/api/_sim` usage outside training modules

## Success Criteria

- [ ] All included stories implemented and their acceptance criteria met
- [ ] Tests passing; `npm run check` green
- [ ] Coverage targets respected (domain 100% branches, server ≥ 80%)
- [ ] Human review complete
- [ ] Commits follow `feat(002-orgatex-integration): ...`
