---
id: 008-weighing-station-ui
unit: 006-weighing-station-ui
intent: 001-assisted-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 001-station-shell-and-status-strip
  - 002-batch-queue-screen
created: '2026-11-04T12:38:32Z'
started: '2026-11-10T12:26:30Z'
completed: '2026-11-10T12:47:34Z'
current_stage: null
stages_completed:
  - name: plan
    completed: '2026-11-10T12:27:51Z'
    artifact: implementation-plan.md
  - name: implement
    completed: '2026-11-10T12:36:03Z'
    artifact: client/src/, implementation-walkthrough.md
  - name: test
    completed: '2026-11-10T12:47:34Z'
    artifact: test-walkthrough.md
requires_bolts:
  - 006-batch-recipe-management
  - 007-weighing-session
enables_bolts:
  - 009-weighing-station-ui
requires_units:
  - 003-batch-recipe-management
blocks: true
complexity:
  avg_complexity: 2
  avg_uncertainty: 1
  max_dependencies: 2
  testing_scope: 2
---

# Bolt: 008-weighing-station-ui

## Overview

Station shell, status strip and Select-batch screen

**Workbook steps served**: WB-19 (Select batch screen)

## Objective

Build the HMI frame (always-dark device, top bar, live clock, operator picker), the status strip and V1 "Select batch" from the APIs only: touch/scan selection, blocked rows, OrgaTEX-unavailable state; typed API client in `client/src/api/` and the shared wedge-scanner hook; English resource file.

## Stories Included

- **001-station-shell-and-status-strip**: the station screen to always show who I am, which station and batch I am on, the time, and the live health of every device (Must)
- **002-batch-queue-screen**: a "Select batch" screen where I touch or scan a released batch to start weighing it (Must)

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
- 006-batch-recipe-management
- 007-weighing-session

### Requires Units
- 003-batch-recipe-management

### Enables
- 009-weighing-station-ui

## Expected Outcome

- V1 matches the prototype and is fed by `GET /api/batches` (no hard-coded data)
- Selecting B-24187 calls batch + recipe and opens the (placeholder) weigh route
- Strip dots reflect station status

## Test Expectations

- RTL: rows, blocked row, scan path, error states, strip combinations
- Architecture check: `fetch` only in `client/src/api/`
- WB-19 evidence: screen, network, test

## Success Criteria

- [ ] All included stories implemented and their acceptance criteria met
- [ ] Tests passing; `npm run check` green
- [ ] Coverage targets respected (domain 100% branches, server ≥ 80%)
- [ ] Human review complete
- [ ] Commits follow `feat(008-weighing-station-ui): ...`
