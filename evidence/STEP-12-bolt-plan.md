# STEP 12 — Bolt Plan (WeighingMS)

Generated 2026-11-04T12:38:32Z by the inception agent. Source of truth: `memory-bank/bolts/{BBB}-{unit}/bolt.md` (17 files). Each file has the full objective, expected outcome, test expectations, stages and frontmatter dependencies.

**17 bolts** (13 Simple, 4 DDD) · **34 / 34 stories assigned** · no circular dependencies.

| Bolt ID | Unit | Type | Stories | Requires | Expected outcome (summary) | Workbook step |
|---|---|---|---|---|---|---|
| 001-orgatex-integration | 001-orgatex-integration | Simple | 001-serve-batches-and-recipes | — | Platform foundation (workspaces, NestJS, Vite, Docker Postgres, Prisma, errors, Swagger, `npm run check`) + Dummy OrgaTEX read API + scenario seed + `ORGATEX_GATEWAY` | WB-14–18 |
| 002-orgatex-integration | 001-orgatex-integration | Simple | 002-accept-consumption-write-back, 003-simulate-orgatex-outage-and-reset | 001 | Idempotent consumption POST, WEIGHING status (U-06), OrgaTEX fault + scenario reset | WB-16, WB-18 |
| 003-device-integration | 002-device-integration | Simple | 001-read-live-weight-and-tare, 002-simulate-dispense-and-exact-weight | 001 | Dummy Scale API (2 scales), tare, deterministic weight simulation, `SCALE_GATEWAY` | WB-16, WB-21 |
| 004-device-integration | 002-device-integration | Simple | 003-detect-scale-offline, 004-scanner-status-and-scan-injection | 003 | Offline detection ≤ 2 s, scale faults, Dummy Scanner | WB-16 |
| 005-ticket-printing | 005-ticket-printing | Simple | 002-print-ticket-via-printer | 001 | Dummy Printer `POST /api/tickets` (201), printer status + fault, `PRINTER_GATEWAY` | WB-16, WB-18 |
| 006-batch-recipe-management | 003-batch-recipe-management | Simple | 001-view-station-batch-queue, 002-select-released-batch, 003-load-recipe-with-lot-and-container | 002 | Station queue, RELEASED-only selection (409), recipe + lots + container/tare master | WB-19 (server) |
| 007-weighing-session | 004-weighing-session | **DDD** | 001-start-or-resume-session, 002-select-scale-automatically, 003-evaluate-weight-against-tolerance, 013-station-status-aggregation | 003, 004, 005, 006 | Session aggregate, scale selection, tolerance/zone evaluation (93.4…94.6 g), station status | WB-21, WB-22 |
| 008-weighing-station-ui | 006-weighing-station-ui | Simple | 001-station-shell-and-status-strip, 002-batch-queue-screen | 006, 007 | HMI shell, top bar, status strip, Select-batch screen from the API | WB-19 |
| 009-weighing-station-ui | 006-weighing-station-ui | Simple | 003-weigh-screen-live-readout, 007-training-simulation-panel | 008, 007, 004 | Weigh screen display with ~10 Hz live readout + training simulation panel | WB-20, WB-21, WB-22 |
| 010-weighing-session | 004-weighing-session | **DDD** | 004-tare-and-retare-component, 005-verify-dyestuff-by-scan, 006-confirm-component-weighing, 007-progress-components-and-quit | 007 | Re-tare, scan verify, immutable confirmation records, strict progression, quit | WB-23, WB-25 |
| 011-weighing-station-ui | 006-weighing-station-ui | Simple | 004-weigh-screen-actions | 009, 010 | OK/Re-tare/Quit keys + F-keys; five components weighable in the UI | WB-23, WB-25 |
| 012-weighing-session | 004-weighing-session | **DDD** | 008-detect-overshoot-and-surplus, 009-supervisor-override | 010 | **WB-24 human decision in ADR stage**, overshoot blocking, supervisor override | WB-24 |
| 013-weighing-station-ui | 006-weighing-station-ui | Simple | 005-overshoot-panel-and-override-dialog | 011, 012 | Surplus panel per WB-24 decision, PIN + reason dialog | WB-24 |
| 014-weighing-session | 004-weighing-session | **DDD** | 010-complete-batch, 011-write-back-consumption-with-retry, 012-batch-weighing-history-and-audit | 012, 002 | Completion (35.322 kg), exactly-once write-back with PENDING/Retry, history + audit | WB-26 |
| 015-ticket-printing | 005-ticket-printing | Simple | 001-compose-ticket-from-records, 003-reprint-ticket | 014, 005 | Ticket from records with real Code 128, print action, REPRINT (Could) | WB-27 |
| 016-weighing-station-ui | 006-weighing-station-ui | Simple | 006-completion-screen-and-ticket | 013, 014, 015 | Confirm & print screen: summary, OrgaTEX status, ticket preview, next batch | WB-26, WB-27, input to WB-28 |
| 017-weighing-station-ui | 006-weighing-station-ui | Simple | 008-end-to-end-batch-and-failure-scenarios | 016 | Playwright full B-24187 flow + failure matrix | WB-29, WB-30 |

## Dependency graph

```mermaid
flowchart TD
    B001["001 orgatex · foundation + read"] --> B002["002 orgatex · write-back, faults"]
    B001 --> B003["003 devices · scales + sim"]
    B001 --> B005["005 tickets · Dummy Printer"]
    B003 --> B004["004 devices · offline + scanner"]
    B002 --> B006["006 batches · queue, select, recipe"]
    B003 --> B007["007 weighing · core DDD"]
    B004 --> B007
    B005 --> B007
    B006 --> B007
    B006 --> B008["008 ui · shell + queue"]
    B007 --> B008
    B008 --> B009["009 ui · weigh readout + sim panel"]
    B007 --> B009
    B004 --> B009
    B007 --> B010["010 weighing · confirm + progression DDD"]
    B009 --> B011["011 ui · weigh actions"]
    B010 --> B011
    B010 --> B012["012 weighing · overshoot + override DDD (WB-24)"]
    B011 --> B013["013 ui · overshoot panel + override"]
    B012 --> B013
    B012 --> B014["014 weighing · completion + write-back DDD"]
    B002 --> B014
    B014 --> B015["015 tickets · compose + print"]
    B005 --> B015
    B013 --> B016["016 ui · Confirm & print"]
    B014 --> B016
    B015 --> B016
    B016 --> B017["017 ui · Playwright E2E + failures"]
```

## Planning decisions to note

1. **Platform foundation lives in bolt 001**, not in its own unit (Checkpoint 3 decision).
2. **The Dummy Printer (story 005/002) is moved into the dummy layer (bolt 005)**, so WB-16 delivers all four dummies. Printing a *composed* ticket is wired in bolt 015. The story's dependency note was updated to match.
3. **The WB-24 overshoot decision is a human stop inside bolt 012** (ADR stage), before any overshoot implementation. U-08 (surplus base) is resolved there.
4. **DDD is used only for unit 004** (weighing-session core: 4 bolts). Everything else uses Simple bolts, per the catalog and unit briefs.
5. **Parallelisable after 001:** 002, 003 and 005 are independent. We will still run them one at a time, as the Workbook prescribes.
6. **WB-28 (UI/UX validation)** is a review after bolt 016. Any fixes it raises become follow-up work recorded at that point.
