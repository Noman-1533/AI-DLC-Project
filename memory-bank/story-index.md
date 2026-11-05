---
mode: single-file
updated: 2026-11-04T12:38:32Z
---

# Story Index

## Intent 001-assisted-weighing-station

**34 stories**: 32 Must, 1 Should, 1 Could. All are confirmed, and each is assigned to a bolt in `memory-bank/bolts/` (see the `assigned_bolt` field in each story).

| Unit | # | Story | Priority | Requirements | Status |
|---|---|---|---|---|---|
| 001-orgatex-integration | 001 | serve-batches-and-recipes | Must | DB-1, DB-2 (source for FR-1/2/3/5) | [x] generated |
| 001-orgatex-integration | 002 | accept-consumption-write-back | Must | FR-17, FR-2 AC5 | [x] generated |
| 001-orgatex-integration | 003 | simulate-orgatex-outage-and-reset | Must | DB-6, DB-2 reset, FR-20 AC4–5 | [x] generated |
| 002-device-integration | 001 | read-live-weight-and-tare | Must | FR-9, DB-4 | [x] generated |
| 002-device-integration | 002 | simulate-dispense-and-exact-weight | Must | DB-4 sim, T-02 | [x] generated |
| 002-device-integration | 003 | detect-scale-offline | Must | FR-9, FR-20 AC1, IR-13 | [x] generated |
| 002-device-integration | 004 | scanner-status-and-scan-injection | Must | DB-3, DB-6, FR-20 AC2 | [x] generated |
| 003-batch-recipe-management | 001 | view-station-batch-queue | Must | FR-1 | [x] generated |
| 003-batch-recipe-management | 002 | select-released-batch | Must | FR-2 | [x] generated |
| 003-batch-recipe-management | 003 | load-recipe-with-lot-and-container | Must | FR-3, FR-5, FR-6 | [x] generated |
| 004-weighing-session | 001 | start-or-resume-session | Must | FR-19 AC1, FR-2 AC6, FR-15 AC1, NFR-4 | [x] generated |
| 004-weighing-session | 002 | select-scale-automatically | Must | FR-8 | [x] generated |
| 004-weighing-session | 003 | evaluate-weight-against-tolerance | Must | FR-10, FR-11, FR-12 | [x] generated |
| 004-weighing-session | 004 | tare-and-retare-component | Must | FR-7 | [x] generated |
| 004-weighing-session | 005 | verify-dyestuff-by-scan | **Should** | FR-4 | [x] generated |
| 004-weighing-session | 006 | confirm-component-weighing | Must | FR-13, NFR-3, NFR-7 | [x] generated |
| 004-weighing-session | 007 | progress-components-and-quit | Must | FR-15 | [x] generated |
| 004-weighing-session | 008 | detect-overshoot-and-surplus | Must | FR-14 | [x] generated |
| 004-weighing-session | 009 | supervisor-override | Must | FR-21 | [x] generated |
| 004-weighing-session | 010 | complete-batch | Must | FR-16 | [x] generated |
| 004-weighing-session | 011 | write-back-consumption-with-retry | Must | FR-17, FR-20 AC5 | [x] generated |
| 004-weighing-session | 012 | batch-weighing-history-and-audit | Must | FR-19 | [x] generated |
| 004-weighing-session | 013 | station-status-aggregation | Must | FR-20 | [x] generated |
| 005-ticket-printing | 001 | compose-ticket-from-records | Must | FR-18 AC2–4 | [x] generated |
| 005-ticket-printing | 002 | print-ticket-via-printer | Must | FR-18 AC1, FR-20 AC3 | [x] generated |
| 005-ticket-printing | 003 | reprint-ticket | **Could** | FR-18 AC5 | [x] generated |
| 006-weighing-station-ui | 001 | station-shell-and-status-strip | Must | FR-20, FR-19 AC1 · UI S1/S2/S3 | [x] generated |
| 006-weighing-station-ui | 002 | batch-queue-screen | Must | FR-1, FR-2 · UI V1 | [x] generated |
| 006-weighing-station-ui | 003 | weigh-screen-live-readout | Must | FR-3–FR-12 · UI V2 | [x] generated |
| 006-weighing-station-ui | 004 | weigh-screen-actions | Must | FR-4, FR-7, FR-13, FR-15 · UI V2 keys | [x] generated |
| 006-weighing-station-ui | 005 | overshoot-panel-and-override-dialog | Must | FR-14, FR-21 · UI V2 panel | [x] generated |
| 006-weighing-station-ui | 006 | completion-screen-and-ticket | Must | FR-16, FR-17, FR-18 · UI V3 | [x] generated |
| 006-weighing-station-ui | 007 | training-simulation-panel | Must | DB-7 (replaces S0) | [x] generated |
| 006-weighing-station-ui | 008 | end-to-end-batch-and-failure-scenarios | Must | NFR-18, WB-29/30 | [x] generated |

## Requirement coverage

| FR | Owning story (rule/contract) | UI story |
|---|---|---|
| FR-1 | 003/001 | 006/002 |
| FR-2 | 003/002 (+ 004/001 resume, 001/002 status) | 006/002 |
| FR-3 | 003/003 | 006/003 |
| FR-4 | 004/005 (AC3–4) · 004/005 session view (AC1–2) | 006/003, 006/004 |
| FR-5 | 003/003 (+ 004/006 record, 004/011 write-back) | 006/003 |
| FR-6 | 003/003 (+ 004/006 record) | 006/003 |
| FR-7 | 004/004 | 006/003, 006/004 |
| FR-8 | 004/002 | 006/003 |
| FR-9 | 002/001, 002/003 | 006/003 |
| FR-10 | 004/003 | 006/003 |
| FR-11 | 004/003 | 006/003 |
| FR-12 | 004/003 | 006/003 |
| FR-13 | 004/006 | 006/004 |
| FR-14 | 004/008 | 006/005 |
| FR-15 | 004/007 | 006/004 |
| FR-16 | 004/010 | 006/006 |
| FR-17 | 001/002 (contract) + 004/011 (orchestration) | 006/006 |
| FR-18 | 005/001, 005/002, 005/003 | 006/006 |
| FR-19 | 004/001, 004/012 | 006/001 |
| FR-20 | 004/013 + 001/003, 002/003, 002/004, 005/002 | 006/001 (+ each view's failure state) |
| FR-21 | 004/009 | 006/005 |

**21 / 21 FRs covered.** DB-1 to DB-7 are all covered. NFR-18 is covered by 006/008.

## Prototype UI/UX coverage (ui-analysis.md)

| Prototype region | Story |
|---|---|
| S1 device frame · S2 top bar · S3 status strip (L618–627) | 006/001 |
| V1 queue (L448–487) | 006/002 |
| V2 weigh: rail, header, badge, readout, bar, tiles (L490–564) | 006/003 |
| V2 action keys F1/F2/F4 (L810–822) | 006/004 |
| V2 surplus panel + override (L545–549, L824–826) | 006/005 |
| V3 done + ticket (L567–616) | 006/006 |
| S0 demo control bar → training simulation panel | 006/007 |
| S4 notes / question pins | Not product (documentation only) |
