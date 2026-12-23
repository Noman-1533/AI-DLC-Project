---
id: 014-weighing-session
unit: 004-weighing-session
intent: 001-assisted-weighing-station
type: ddd-construction-bolt
status: complete
stories:
  - 010-complete-batch
  - 011-write-back-consumption-with-retry
  - 012-batch-weighing-history-and-audit
created: '2026-11-04T12:38:32Z'
started: '2026-12-22T17:43:30Z'
completed: '2026-12-23T05:01:48Z'
current_stage: null
stages_completed:
  - name: model
    completed: '2026-12-22T17:45:03Z'
    artifact: ddd-01-domain-model.md
  - name: design
    completed: '2026-12-22T17:48:35Z'
    artifact: ddd-02-technical-design.md
  - name: adr
    completed: '2026-12-22T19:00:28Z'
    artifact: adr-006-completion-and-synchronous-write-back.md
  - name: implement
    completed: '2026-12-23T04:35:39Z'
    artifact: implementation-walkthrough.md
  - name: test
    completed: '2026-12-23T05:01:46Z'
    artifact: ddd-03-test-report.md
requires_bolts:
  - 012-weighing-session
  - 002-orgatex-integration
enables_bolts:
  - 015-ticket-printing
  - 016-weighing-station-ui
requires_units:
  - 001-orgatex-integration
blocks: true
complexity:
  avg_complexity: 2
  avg_uncertainty: 1
  max_dependencies: 3
  testing_scope: 2
---

# Bolt: 014-weighing-session

## Overview

Batch completion, idempotent OrgaTEX write-back with Retry, history and audit

**Workbook steps served**: WB-26 (OrgaTEX write-back), WB-25 (records via API)

## Objective

Complete the session when all components are confirmed (`409 BATCH_INCOMPLETE` otherwise; total, elapsed, all-within-tolerance), generate and persist a stable Idempotency-Key, post consumption via `ORGATEX_GATEWAY` with CONFIRMED / PENDING + manual Retry, and expose the batch weighing history and audit trail.

## Stories Included

- **010-complete-batch**: the batch to complete automatically when the last component is confirmed, with a summary of what was dispensed (Must)
- **011-write-back-consumption-with-retry**: the actual consumption of a completed batch written back to OrgaTEX exactly once, even if OrgaTEX is temporarily down (Must)
- **012-batch-weighing-history-and-audit**: to retrieve a batch's complete weighing history and audit trail (Must)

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
- 012-weighing-session
- 002-orgatex-integration

### Requires Units
- 001-orgatex-integration

### Enables
- 015-ticket-printing
- 016-weighing-station-ui

## Expected Outcome

- Completing B-24187 → exactly one `POST /api/batches/B-24187/consumption` → 200; batch WEIGHED; total 35.322 kg
- OrgaTEX fault → PENDING; Retry after restore → CONFIRMED, still one posting
- History endpoint returns full traceability (WB-25/26 evidence)

## Test Expectations

- Domain tests: completion guard, sum in mg, overridden flag
- Supertest with real dummy + fault: fail → PENDING → retry → one posting; restart while PENDING
- Supertest: history/audit fields

## Success Criteria

- [ ] All included stories implemented and their acceptance criteria met
- [ ] Tests passing; `npm run check` green
- [ ] Coverage targets respected (domain 100% branches, server ≥ 80%)
- [ ] Human review complete
- [ ] Commits follow `feat(014-weighing-session): ...`
