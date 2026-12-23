---
id: 016-weighing-station-ui
unit: 006-weighing-station-ui
intent: 001-assisted-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 006-completion-screen-and-ticket
created: '2026-11-04T12:38:32Z'
started: '2026-12-23T06:51:44Z'
completed: '2026-12-23T09:32:34Z'
current_stage: null
stages_completed:
  - name: plan
    completed: '2026-12-23T07:04:39Z'
    artifact: implementation-plan.md
  - name: implement
    completed: '2026-12-23T08:39:54Z'
    artifact: implementation-walkthrough.md
  - name: test
    completed: '2026-12-23T09:32:28Z'
    artifact: test-walkthrough.md
requires_bolts:
  - 013-weighing-station-ui
  - 014-weighing-session
  - 015-ticket-printing
enables_bolts:
  - 017-weighing-station-ui
requires_units:
  - 005-ticket-printing
blocks: true
complexity:
  avg_complexity: 2
  avg_uncertainty: 1
  max_dependencies: 2
  testing_scope: 2
---

# Bolt: 016-weighing-station-ui

## Overview

Confirm & print screen: summary, write-back status, ticket preview, next batch

**Workbook steps served**: WB-26 (UI), WB-27 (ticket UI), WB-28 (UI/UX validation input)

## Objective

Reproduce V3 from API data: summary (5 of 5, all within tolerance, 35.322 kg, elapsed, operator), "Written to OrgaTEX · CONFIRMED hh:mm:ss" or PENDING + Retry, ticket preview with barcode, Print ticket (F1) with printer error + Retry, Next batch (F3) back to the queue showing WEIGHED.

## Stories Included

- **006-completion-screen-and-ticket**: a "Confirm & print" screen that summarises the finished batch, shows whether it reached OrgaTEX, previews the ticket and lets me print and move to the next batch (Must)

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
- 013-weighing-station-ui
- 014-weighing-session
- 015-ticket-printing

### Requires Units
- 005-ticket-printing

### Enables
- 017-weighing-station-ui

## Expected Outcome

- Complete application flow works end to end in the browser
- Ready for the WB-28 side-by-side comparison with the prototype

## Test Expectations

- RTL: CONFIRMED/PENDING, printer error, F1/F3
- WB-26 UI and WB-27 ticket screenshots

## Success Criteria

- [ ] All included stories implemented and their acceptance criteria met
- [ ] Tests passing; `npm run check` green
- [ ] Coverage targets respected (domain 100% branches, server ≥ 80%)
- [ ] Human review complete
- [ ] Commits follow `feat(016-weighing-station-ui): ...`
