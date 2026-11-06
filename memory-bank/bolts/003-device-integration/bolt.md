---
id: 003-device-integration
unit: 002-device-integration
intent: 001-assisted-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 001-read-live-weight-and-tare
  - 002-simulate-dispense-and-exact-weight
created: '2026-11-04T12:38:32Z'
started: '2026-11-06T06:11:22Z'
completed: '2026-11-06T10:03:20Z'
current_stage: null
stages_completed:
  - name: plan
    completed: '2026-11-06T06:13:50Z'
    artifact: implementation-plan.md
  - name: implement
    completed: '2026-11-06T06:36:38Z'
    artifact: implementation-walkthrough.md
  - name: test
    completed: '2026-11-06T10:03:04Z'
    artifact: test-walkthrough.md
requires_bolts:
  - 001-orgatex-integration
enables_bolts:
  - 004-device-integration
  - 007-weighing-session
requires_units: []
blocks: true
complexity:
  avg_complexity: 2
  avg_uncertainty: 1
  max_dependencies: 1
  testing_scope: 2
---

# Bolt: 003-device-integration

## Overview

Dummy Scale API + weight simulation

**Workbook steps served**: WB-16, WB-18, WB-21 (scale API)

## Objective

Deliver `GET /api/scales`, `/:scaleId/status`, `/:scaleId/weight`, `POST /:scaleId/tare` for `scale-3kg` and `scale-32kg`, the deterministic simulated weight model (dispense ramp, overshoot, set-weight, remove) under `/api/_sim/scales/...`, and `SCALE_GATEWAY` + `DummyScaleAdapter` over HTTP.

## Stories Included

- **001-read-live-weight-and-tare**: to list the station's scales, read each scale's current net weight with a stable flag, and tare it (Must)
- **002-simulate-dispense-and-exact-weight**: training controls that make a dummy scale dispense towards a landing value, overshoot, take an exact weight, or have material removed (Must)

## Bolt Type

**Type**: Simple Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/simple-construction-bolt.md`

## Stages

- ✅ **1. Plan**: Complete (approved 2026-11-06T06:13:50Z, Checkpoint 5) → implementation-plan.md
- ⏳ **2. Implement**: In progress → source code + implementation-walkthrough.md
- [ ] **3. Test**: Pending → test-walkthrough.md

Human validation checkpoint after the Plan stage and after Test (Workbook Checkpoint 5 pattern).

## Dependencies

### Requires
- 001-orgatex-integration

### Enables
- 004-device-integration
- 007-weighing-session

## Expected Outcome

- `GET /api/scales/scale-3kg/weight` returns `weightMg`, `isStable`, `timestamp`
- set-weight 93400/93500/94000/94500/94600 mg read back exactly; dispense settles; tare zeroes
- Endpoint fast enough for 10 Hz polling

## Test Expectations

- Unit tests: ramp model with fake clock (monotone, settles exactly)
- Supertest: every scale + sim endpoint; 404 unknown scale

## Success Criteria

- [ ] All included stories implemented and their acceptance criteria met
- [ ] Tests passing; `npm run check` green
- [ ] Coverage targets respected (domain 100% branches, server ≥ 80%)
- [ ] Human review complete
- [ ] Commits follow `feat(003-device-integration): ...`
