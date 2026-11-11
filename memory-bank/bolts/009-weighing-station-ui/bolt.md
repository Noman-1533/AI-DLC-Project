---
id: 009-weighing-station-ui
unit: 006-weighing-station-ui
intent: 001-assisted-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 003-weigh-screen-live-readout
  - 007-training-simulation-panel
created: '2026-11-04T12:38:32Z'
started: '2026-11-10T12:52:00Z'
completed: '2026-11-10T13:39:36Z'
current_stage: null
stages_completed:
  - name: plan
    completed: '2026-11-10T13:17:20Z'
    artifact: implementation-plan.md
  - name: implement
    completed: '2026-11-10T13:27:00Z'
    artifact: implementation-walkthrough.md
  - name: test
    completed: '2026-11-10T13:39:36Z'
    artifact: test-walkthrough.md
requires_bolts:
  - 008-weighing-station-ui
  - 007-weighing-session
  - 004-device-integration
enables_bolts:
  - 011-weighing-station-ui
requires_units:
  - 004-weighing-session
  - 002-device-integration
blocks: true
complexity:
  avg_complexity: 2
  avg_uncertainty: 1
  max_dependencies: 2
  testing_scope: 2
---

# Bolt: 009-weighing-station-ui

## Overview

Weigh screen: live readout, rail, header, bar + training simulation panel

**Workbook steps served**: WB-20 (Weigh screen), WB-21 (scale API in UI), WB-22 (tolerance UI)

## Objective

Reproduce V2 display (rail, header meta, scale badge, 52 px readout, bar with target line and tolerance band, tiles, status line, SCALE OFFLINE) driven by ~10 Hz polling of the live evaluation; and the separate training simulation panel (dispense, overshoot, set weight, remove, scan, faults, reset).

## Stories Included

- **003-weigh-screen-live-readout**: a weigh screen showing the active component, its scale, a large live readout with a coloured bar, and what is still to weigh (Must)
- **007-training-simulation-panel**: a clearly separate simulation panel to dispense, overshoot, set exact weights, remove material, scan codes, inject faults and reset (Must)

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
- 008-weighing-station-ui
- 007-weighing-session
- 004-device-integration

### Requires Units
- 004-weighing-session
- 002-device-integration

### Enables
- 011-weighing-station-ui

## Expected Outcome

- Readout follows the dummy scale ≤ 200 ms; zone colours from the server
- Yellow RGB on 3 kg precision → Sodium Sulphate on 32 kg floor (badge, units, source switch)
- Simulation panel drives every `/api/_sim` control and sits outside the HMI frame

## Test Expectations

- RTL: each zone, offline, kg formatting; polling hook with fake timers
- RTL: each panel control hits the right endpoint
- WB-20/21/22 UI evidence

## Success Criteria

- [ ] All included stories implemented and their acceptance criteria met
- [ ] Tests passing; `npm run check` green
- [ ] Coverage targets respected (domain 100% branches, server ≥ 80%)
- [ ] Human review complete
- [ ] Commits follow `feat(009-weighing-station-ui): ...`
