---
id: 004-device-integration
unit: 002-device-integration
intent: 001-assisted-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 003-detect-scale-offline
  - 004-scanner-status-and-scan-injection
created: '2026-11-04T12:38:32Z'
started: '2026-11-06T10:05:24Z'
completed: '2026-11-06T13:55:58Z'
current_stage: null
stages_completed:
  - name: plan
    completed: '2026-11-06T11:59:45Z'
    artifact: implementation-plan.md
  - name: implement
    completed: '2026-11-06T13:51:15Z'
    artifact: implementation-walkthrough.md
  - name: test
    completed: '2026-11-06T13:55:57Z'
    artifact: test-walkthrough.md
requires_bolts:
  - 003-device-integration
enables_bolts:
  - 007-weighing-session
  - 009-weighing-station-ui
requires_units: []
blocks: true
complexity:
  avg_complexity: 2
  avg_uncertainty: 1
  max_dependencies: 1
  testing_scope: 2
---

# Bolt: 004-device-integration

## Overview

Scale offline detection + Dummy Scanner

**Workbook steps served**: WB-16 (Dummy Scanner), WB-30 prep

## Objective

Add scale fault switches and ≤ 2 s offline/stale detection in the adapter (`SCALE_UNAVAILABLE`), plus the Dummy Scanner: status, `/api/_sim/scanner/scan` and scanner fault, behind `SCANNER_GATEWAY`.

## Stories Included

- **003-detect-scale-offline**: the station to know within 2 seconds when a scale stops reporting, and when it comes back (Must)
- **004-scanner-status-and-scan-injection**: a Dummy Scanner whose status I can toggle and through which I can "scan" a code (Must)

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
- 003-device-integration

### Enables
- 007-weighing-session
- 009-weighing-station-ui

## Expected Outcome

- Scale fault → 503 + gateway offline within 2 s; other scale unaffected; recovery intact
- Scanner status / fault / scan injection endpoints working

## Test Expectations

- Adapter unit test with fake clock: stale at 2001 ms → offline
- Supertest: fault/restore for each scale and the scanner; scan validation

## Success Criteria

- [ ] All included stories implemented and their acceptance criteria met
- [ ] Tests passing; `npm run check` green
- [ ] Coverage targets respected (domain 100% branches, server ≥ 80%)
- [ ] Human review complete
- [ ] Commits follow `feat(004-device-integration): ...`
