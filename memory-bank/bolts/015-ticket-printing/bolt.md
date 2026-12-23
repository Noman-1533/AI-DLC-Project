---
id: 015-ticket-printing
unit: 005-ticket-printing
intent: 001-assisted-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 001-compose-ticket-from-records
  - 003-reprint-ticket
created: '2026-11-04T12:38:32Z'
started: '2026-12-23T05:04:10Z'
completed: '2026-12-23T06:05:04Z'
current_stage: null
stages_completed:
  - name: plan
    completed: '2026-12-23T05:06:06Z'
    artifact: implementation-plan.md
  - name: implement
    completed: '2026-12-23T05:42:08Z'
    artifact: implementation-walkthrough.md
  - name: test
    completed: '2026-12-23T06:05:02Z'
    artifact: test-walkthrough.md
requires_bolts:
  - 014-weighing-session
  - 005-ticket-printing
enables_bolts:
  - 016-weighing-station-ui
requires_units:
  - 004-weighing-session
blocks: true
complexity:
  avg_complexity: 2
  avg_uncertainty: 1
  max_dependencies: 2
  testing_scope: 2
---

# Bolt: 015-ticket-printing

## Overview

Ticket composition from records, print action, reprint

**Workbook steps served**: WB-27 (ticket generation)

## Objective

Compose the weighing ticket from stored records + configurable header with a real Code 128 barcode of the batch id, add the WeighingMS print action that sends it through `PRINTER_GATEWAY` (TICKET audit), and the Could-priority REPRINT marking.

## Stories Included

- **001-compose-ticket-from-records**: a weighing ticket built from the stored records of the completed batch, with a scannable barcode (Must)
- **003-reprint-ticket**: to reprint a ticket that is clearly marked as a reprint (Could)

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
- 014-weighing-session
- 005-ticket-printing

### Requires Units
- 004-weighing-session

### Enables
- 016-weighing-station-ui

## Expected Outcome

- Ticket for B-24187 contains all prototype fields; barcode decodes to "B-24187"
- Print → 201 via Dummy Printer; printer fault → 503 + batch still complete
- Second print marked REPRINT (Could)

## Test Expectations

- Unit: field mapping, unit formatting, override notice, barcode round-trip decode
- Supertest: compose 409 when incomplete, print 201/503, reprint flag

## Success Criteria

- [ ] All included stories implemented and their acceptance criteria met
- [ ] Tests passing; `npm run check` green
- [ ] Coverage targets respected (domain 100% branches, server ≥ 80%)
- [ ] Human review complete
- [ ] Commits follow `feat(015-ticket-printing): ...`
