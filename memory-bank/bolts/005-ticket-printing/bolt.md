---
id: 005-ticket-printing
unit: 005-ticket-printing
intent: 001-assisted-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 002-print-ticket-via-printer
created: '2026-11-04T12:38:32Z'
started: '2026-11-06T13:58:08Z'
completed: '2026-11-10T10:50:40Z'
current_stage: null
stages_completed:
  - name: plan
    completed: '2026-11-10T10:39:40Z'
    artifact: implementation-plan.md
  - name: implement
    completed: '2026-11-10T10:47:29Z'
    artifact: implementation-walkthrough.md
  - name: test
    completed: '2026-11-10T10:50:39Z'
    artifact: test-walkthrough.md
requires_bolts:
  - 001-orgatex-integration
enables_bolts:
  - 007-weighing-session
  - 015-ticket-printing
requires_units: []
blocks: true
complexity:
  avg_complexity: 1
  avg_uncertainty: 1
  max_dependencies: 1
  testing_scope: 2
---

# Bolt: 005-ticket-printing

## Overview

Dummy Printer API + PRINTER_GATEWAY

**Workbook steps served**: WB-16 (Dummy Printer), WB-18

## Objective

Complete the dummy integration layer with `POST /api/tickets` (201 + ticketId + rendered preview, stored print jobs), printer status, `/api/_sim/printer/fault`, and `PRINTER_GATEWAY` + `DummyPrinterAdapter`. The WeighingMS-side "print the composed ticket" action is wired in bolt 015 once tickets can be composed.

## Stories Included

- **002-print-ticket-via-printer**: to print the ticket (F1) and, if the printer is down, retry later without affecting the completed batch (Must)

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
- 001-orgatex-integration

### Enables
- 007-weighing-session
- 015-ticket-printing

## Expected Outcome

- `POST /api/tickets` → 201 with preview; jobs retrievable for evidence
- Printer fault → `503 PRINTER_UNAVAILABLE`; restore → 201

## Test Expectations

- Supertest: 201, 400 invalid body, fault/restore
- Adapter unit test: error mapping

## Success Criteria

- [ ] All included stories implemented and their acceptance criteria met
- [ ] Tests passing; `npm run check` green
- [ ] Coverage targets respected (domain 100% branches, server ≥ 80%)
- [ ] Human review complete
- [ ] Commits follow `feat(005-ticket-printing): ...`
