---
id: 013-weighing-station-ui
unit: 006-weighing-station-ui
intent: 001-assisted-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 005-overshoot-panel-and-override-dialog
created: '2026-11-04T12:38:32Z'
started: '2026-12-22T17:12:37Z'
completed: '2026-12-22T17:41:52Z'
current_stage: null
stages_completed:
  - name: plan
    completed: '2026-12-22T17:13:32Z'
    artifact: implementation-plan.md
  - name: implement
    completed: '2026-12-22T17:36:42Z'
    artifact: implementation-walkthrough.md
  - name: test
    completed: '2026-12-22T17:41:51Z'
    artifact: test-walkthrough.md
requires_bolts:
  - 011-weighing-station-ui
  - 012-weighing-session
enables_bolts:
  - 016-weighing-station-ui
requires_units: []
blocks: true
complexity:
  avg_complexity: 2
  avg_uncertainty: 2
  max_dependencies: 1
  testing_scope: 2
---

# Bolt: 013-weighing-station-ui

## Overview

Overshoot panel and supervisor override dialog

**Workbook steps served**: WB-24 (overshoot UI)

## Objective

Render the over state, surplus panel and recovery options per the WB-24 decision (not the prototype's hard-coded recalculation), and the masked PIN + reason dialog with "OVERRIDE REQUESTED — AWAITING SUPERVISOR".

## Stories Included

- **005-overshoot-panel-and-override-dialog**: an unmistakable over-tolerance warning with the surplus and my options, and a supervisor PIN dialog for an authorised exception (Must)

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
- 011-weighing-station-ui
- 012-weighing-session

### Enables
- 016-weighing-station-ui

## Expected Outcome

- Simulated overshoot shows the panel; removal hides it; override confirms as OVERRIDDEN

## Test Expectations

- RTL: over state, panel hide, dialog validation, PIN cleared on close
- WB-24 UI screenshot

## Success Criteria

- [ ] All included stories implemented and their acceptance criteria met
- [ ] Tests passing; `npm run check` green
- [ ] Coverage targets respected (domain 100% branches, server ≥ 80%)
- [ ] Human review complete
- [ ] Commits follow `feat(013-weighing-station-ui): ...`
