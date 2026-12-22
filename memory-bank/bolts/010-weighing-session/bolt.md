---
id: 010-weighing-session
unit: 004-weighing-session
intent: 001-assisted-weighing-station
type: ddd-construction-bolt
status: complete
stories:
  - 004-tare-and-retare-component
  - 005-verify-dyestuff-by-scan
  - 006-confirm-component-weighing
  - 007-progress-components-and-quit
created: '2026-11-04T12:38:32Z'
started: '2026-11-11T12:14:00Z'
completed: '2026-12-22T13:09:51Z'
current_stage: null
stages_completed:
  - name: model
    completed: '2026-11-11T12:58:28Z'
    artifact: ddd-01-domain-model.md
  - name: design
    completed: '2026-11-11T13:17:21Z'
    artifact: ddd-02-technical-design.md
  - name: adr
    completed: '2026-11-11T14:31:30Z'
    artifact: adr-004-insert-only-tables-by-trigger.md
  - name: implement
    completed: '2026-12-22T12:16:52Z'
    artifact: implementation-walkthrough.md
  - name: test
    completed: '2026-12-22T13:08:37Z'
    artifact: ddd-03-test-report.md
requires_bolts:
  - 007-weighing-session
enables_bolts:
  - 011-weighing-station-ui
  - 012-weighing-session
requires_units: []
blocks: true
complexity:
  avg_complexity: 3
  avg_uncertainty: 1
  max_dependencies: 2
  testing_scope: 2
---

# Bolt: 010-weighing-session

## Overview

Tare, identity, confirmation and component progression

**Workbook steps served**: WB-23 (progression), WB-25 (confirmation)

## Objective

Extend the aggregate with re-tare (real tare + RETARE audit), dyestuff scan verification (D-09), server-re-validated confirmation creating insert-only WeighingRecords with snapshots in one transaction, strict sequence progression and Quit/ABANDON with resumable batch.

## Stories Included

- **004-tare-and-retare-component**: the scale tared with the empty container when a component becomes active, and to re-tare (F2) if I need to restart it (Must)
- **005-verify-dyestuff-by-scan**: to scan the dyestuff container's code and be told whether it is the right dyestuff (Should)
- **006-confirm-component-weighing**: to confirm a component (OK, F1) when its weight is within tolerance, creating a permanent record (Must)
- **007-progress-components-and-quit**: the next component to become active automatically after each confirmation, in recipe order, and to be able to quit (F4) a component and return to the queue (Must)

## Bolt Type

**Type**: DDD Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/ddd-construction-bolt.md`

## Stages

- [ ] **1. Model**: Pending → ddd-01-domain-model.md
- [ ] **2. Design**: Pending → ddd-02-technical-design.md
- [ ] **3. ADR**: Pending → adr-*.md (optional)
- [ ] **4. Implement**: Pending → server/src/modules/weighing/
- [ ] **5. Test**: Pending → ddd-03-test-report.md

Human validation checkpoint after the Model, Design and ADR stages and after Test (Workbook Checkpoint 5 pattern).

## Dependencies

### Requires
- 007-weighing-session

### Enables
- 011-weighing-station-ui
- 012-weighing-session

## Expected Outcome

- Confirm at 94.2 g produces the full record (`STEP-25-transaction.json`)
- 422 outside tolerance, 503 scale offline, 409 out of sequence / already confirmed
- Five components progress strictly; quit → resumable at the right component

## Test Expectations

- Domain tests: confirm guard, sequence invariant, quit transition, verify states (100% branches)
- Supertest: record fields, 422/503/409, audit rows, kill-after-200 durability

## Success Criteria

- [ ] All included stories implemented and their acceptance criteria met
- [ ] Tests passing; `npm run check` green
- [ ] Coverage targets respected (domain 100% branches, server ≥ 80%)
- [ ] Human review complete
- [ ] Commits follow `feat(010-weighing-session): ...`
