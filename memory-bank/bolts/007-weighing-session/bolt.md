---
id: 007-weighing-session
unit: 004-weighing-session
intent: 001-assisted-weighing-station
type: ddd-construction-bolt
status: complete
stories:
  - 001-start-or-resume-session
  - 002-select-scale-automatically
  - 003-evaluate-weight-against-tolerance
  - 013-station-status-aggregation
created: '2026-11-04T12:38:32Z'
started: '2026-11-10T11:41:28Z'
completed: '2026-11-10T12:23:55Z'
current_stage: null
stages_completed:
  - name: model
    completed: '2026-11-10T11:43:21Z'
    artifact: ddd-01-domain-model.md
  - name: design
    completed: '2026-11-10T11:45:51Z'
    artifact: ddd-02-technical-design.md
  - name: adr
    completed: '2026-11-10T11:47:48Z'
    artifact: adr-001-live-view-offline-state.md, adr-002-one-open-session-per-batch.md, adr-003-recipe-snapshot-at-session-start.md
  - name: implement
    completed: '2026-11-10T12:04:02Z'
    artifact: server/src/modules/weighing/, implementation-walkthrough.md
  - name: test
    completed: '2026-11-10T12:23:48Z'
    artifact: ddd-03-test-report.md
requires_bolts:
  - 003-device-integration
  - 004-device-integration
  - 005-ticket-printing
  - 006-batch-recipe-management
enables_bolts:
  - 008-weighing-station-ui
  - 009-weighing-station-ui
  - 010-weighing-session
requires_units:
  - 002-device-integration
  - 003-batch-recipe-management
blocks: true
complexity:
  avg_complexity: 3
  avg_uncertainty: 1
  max_dependencies: 2
  testing_scope: 2
---

# Bolt: 007-weighing-session

## Overview

Weighing session core: aggregate, scale selection, tolerance evaluation, station status

**Workbook steps served**: WB-21 (scale switching), WB-22 (tolerance)

## Objective

Model the WeighingSession aggregate (operator, start/resume, active component), the scale-selection rule (≤ 2,000 g → 3 kg, configurable), and the pure tolerance/zone/remaining/bar evaluation in integer mg, exposed as the session view + live-evaluation endpoint polled by the UI; plus the station status aggregation for the strip.

## Stories Included

- **001-start-or-resume-session**: to identify myself and start weighing a selected batch, or pick up where I left off after a quit or a restart (Must)
- **002-select-scale-automatically**: the station to pick the right scale for each component automatically (Must)
- **003-evaluate-weight-against-tolerance**: each live reading turned into target, still-to-weigh, a progress position and a clear zone (under / near / ok / over) (Must)
- **013-station-status-aggregation**: one up-to-date view of the health of both scales, the scanner, the printer and OrgaTEX (Must)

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
- 003-device-integration
- 004-device-integration
- 005-ticket-printing
- 006-batch-recipe-management

### Requires Units
- 002-device-integration
- 003-batch-recipe-management

### Enables
- 008-weighing-station-ui
- 009-weighing-station-ui
- 010-weighing-session

## Expected Outcome

- Session starts/resumes for B-24187 with R. Karim; Blue RSPL active
- Live evaluation returns zone, remainingMg, barMaxMg, canConfirm, surplusMg from the selected scale
- Station status endpoint reports all five dependencies
- Domain model + technical design + ADRs recorded (DDD stages)

## Test Expectations

- Mandatory tolerance boundaries 93.4/93.5/94.0/94.5/94.6 g and 23.880/24.120 kg — pure domain, 100% branches
- Scale-selection boundary 2,000,000 / 2,000,100 mg; threshold from config
- Supertest: start, resume after restart, live evaluation, status under faults
- `STEP-22-tolerance-tests.txt` evidence

## Success Criteria

- [ ] All included stories implemented and their acceptance criteria met
- [ ] Tests passing; `npm run check` green
- [ ] Coverage targets respected (domain 100% branches, server ≥ 80%)
- [ ] Human review complete
- [ ] Commits follow `feat(007-weighing-session): ...`
