---
id: 017-weighing-station-ui
unit: 006-weighing-station-ui
intent: 001-assisted-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 008-end-to-end-batch-and-failure-scenarios
created: '2026-11-04T12:38:32Z'
started: '2026-12-23T09:50:58Z'
completed: '2026-12-23T12:36:06Z'
current_stage: null
stages_completed:
  - name: plan
    completed: '2026-12-23T10:14:51Z'
    artifact: implementation-plan.md
  - name: implement
    completed: '2026-12-23T10:53:12Z'
    artifact: implementation-walkthrough.md
  - name: test
    completed: '2026-12-23T12:35:59Z'
    artifact: test-walkthrough.md
requires_bolts:
  - 016-weighing-station-ui
enables_bolts: []
requires_units:
  - 001-orgatex-integration
  - 002-device-integration
  - 003-batch-recipe-management
  - 004-weighing-session
  - 005-ticket-printing
blocks: true
complexity:
  avg_complexity: 2
  avg_uncertainty: 1
  max_dependencies: 3
  testing_scope: 3
---

# Bolt: 017-weighing-station-ui

## Overview

Playwright end-to-end: full B-24187 flow and failure scenarios

**Workbook steps served**: WB-29 (Playwright E2E), WB-30 (failure scenarios)

## Objective

Automate the complete B-24187 scenario and every failure scenario (scale/OrgaTEX/printer unavailable, under/over tolerance, re-tare, quit, incomplete batch, override) through the real UI, server and dummies; produce the Playwright report and the failure matrix.

## Stories Included

- **008-end-to-end-batch-and-failure-scenarios**: automated end-to-end tests that run the complete B-24187 batch and every defined failure through the real UI, server and dummies (Must)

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
- 016-weighing-station-ui

### Requires Units
- 001-orgatex-integration
- 002-device-integration
- 003-batch-recipe-management
- 004-weighing-session
- 005-ticket-printing

### Enables
- Final validation (WB-28 → WB-35)

## Expected Outcome

- `npm run test:e2e` green; `STEP-29-playwright-report/`
- `STEP-30-failure-tests.md` Scenario | Expected | Actual | Pass all filled from real runs

## Test Expectations

- Playwright specs, each starting with `/api/_sim/reset`; assertions on stable codes and resource-file texts

## Success Criteria

- [ ] All included stories implemented and their acceptance criteria met
- [ ] Tests passing; `npm run check` green
- [ ] Coverage targets respected (domain 100% branches, server ≥ 80%)
- [ ] Human review complete
- [ ] Commits follow `feat(017-weighing-station-ui): ...`
