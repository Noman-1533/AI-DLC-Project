---
id: 011-weighing-station-ui
unit: 006-weighing-station-ui
intent: 001-assisted-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 004-weigh-screen-actions
created: '2026-11-04T12:38:32Z'
started: '2026-12-22T13:12:20Z'
completed: '2026-12-22T16:23:58Z'
current_stage: null
stages_completed:
  - name: plan
    completed: '2026-12-22T13:13:35Z'
    artifact: implementation-plan.md
  - name: implement
    completed: '2026-12-22T15:35:57Z'
    artifact: implementation-walkthrough.md
  - name: test
    completed: '2026-12-22T16:23:56Z'
    artifact: test-walkthrough.md
requires_bolts:
  - 009-weighing-station-ui
  - 010-weighing-session
enables_bolts:
  - 013-weighing-station-ui
requires_units: []
blocks: true
complexity:
  avg_complexity: 2
  avg_uncertainty: 1
  max_dependencies: 2
  testing_scope: 2
---

# Bolt: 011-weighing-station-ui

## Overview

Weigh screen actions: OK (F1), Re-tare (F2), Quit (F4), scan verify

**Workbook steps served**: WB-23 (five-component demo), WB-25 (confirmation UI)

## Objective

Wire the V2 action keys and F-keys to the session API with enable/disable from `canConfirm`, quit confirmation dialog, verified/wrong-dyestuff messages, in-flight lock; ≥ 62 px keys.

## Stories Included

- **004-weigh-screen-actions**: large OK · Confirm (F1), Re-tare (F2) and Quit (F4) keys, plus scan-to-verify, that behave exactly as the station rules say (Must)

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
- 009-weighing-station-ui
- 010-weighing-session

### Enables
- 013-weighing-station-ui

## Expected Outcome

- All five components can be weighed and confirmed through the UI with the simulation panel
- Confirm disabled at 93.4 / 94.6 g, enabled at 93.5 / 94.0 / 94.5 g

## Test Expectations

- RTL: enable/disable matrix, F-keys, quit dialog, scan messages, 422 handling
- WB-23 screen recording; WB-25 confirmation screenshot

## Success Criteria

- [ ] All included stories implemented and their acceptance criteria met
- [ ] Tests passing; `npm run check` green
- [ ] Coverage targets respected (domain 100% branches, server ≥ 80%)
- [ ] Human review complete
- [ ] Commits follow `feat(011-weighing-station-ui): ...`
