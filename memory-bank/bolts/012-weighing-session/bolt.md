---
id: 012-weighing-session
unit: 004-weighing-session
intent: 001-assisted-weighing-station
type: ddd-construction-bolt
status: complete
stories:
  - 008-detect-overshoot-and-surplus
  - 009-supervisor-override
created: '2026-11-04T12:38:32Z'
started: '2026-12-22T16:25:52Z'
completed: '2026-12-22T17:11:33Z'
current_stage: null
stages_completed:
  - name: model
    completed: '2026-12-22T16:28:12Z'
    artifact: ddd-01-domain-model.md
  - name: design
    completed: '2026-12-22T16:32:16Z'
    artifact: ddd-02-technical-design.md
  - name: adr
    completed: '2026-12-22T16:33:54Z'
    artifact: adr-005-overshoot-block-and-recover.md
  - name: implement
    completed: '2026-12-22T16:56:29Z'
    artifact: implementation-walkthrough.md
  - name: test
    completed: '2026-12-22T17:11:32Z'
    artifact: ddd-03-test-report.md
requires_bolts:
  - 010-weighing-session
enables_bolts:
  - 013-weighing-station-ui
  - 014-weighing-session
requires_units: []
blocks: true
complexity:
  avg_complexity: 3
  avg_uncertainty: 3
  max_dependencies: 1
  testing_scope: 2
---

# Bolt: 012-weighing-session

## Overview

Overshoot detection, surplus and supervisor override

**Workbook steps served**: WB-24 (overshoot decision — human decision stop)

## Objective

Detect overshoot, compute surplus (U-08 resolved here), block normal confirmation, expose recovery actions, and implement the supervisor override (hashed PIN + mandatory reason → OVERRIDDEN). The ADR stage hosts the WB-24 decision: options presented, human chooses, decision recorded in `STEP-24-overshoot-decision.md` before implementation.

## Stories Included

- **008-detect-overshoot-and-surplus**: to be told clearly when I have dispensed too much, by how much, and what I can do about it (Must)
- **009-supervisor-override**: to authorise confirming an out-of-tolerance weight with my PIN and a reason (Must)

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
- 010-weighing-session

### Enables
- 013-weighing-station-ui
- 014-weighing-session

## Expected Outcome

- WB-24 training rule decided by the team and recorded as an ADR
- 96.4 g → surplus +2.4 g (+2.6%), confirm blocked; recovery by removal works
- Override: 409 when in band, 403 wrong PIN, 400 no reason, OVERRIDDEN record on success; PIN never logged

## Test Expectations

- Domain tests: surplus in mg, 94.5 ok / 94.6 over, override applicability
- Supertest: override paths; log-capture test for PIN absence
- WB-24 test evidence

## Success Criteria

- [ ] All included stories implemented and their acceptance criteria met
- [ ] Tests passing; `npm run check` green
- [ ] Coverage targets respected (domain 100% branches, server ≥ 80%)
- [ ] Human review complete
- [ ] Commits follow `feat(012-weighing-session): ...`
