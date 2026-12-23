# Step 28 — UI/UX validation against the prototype

**Date:** 2026-12-23
**Prototype:** `docs/customize-weighing-station.html` (opened from disk, question pins off)
**Implementation:** the built app (`node server/dist/main.js`, serving the built client) on `http://localhost:3987`, against `weighingms_test` with the training simulators
**How the screenshots were made:** one Playwright run in Chrome at 1280 px wide. The prototype's device screen is captured for each of its three views; for screen 2 the prototype's "Simulate dispense" was run, so it lands inside the tolerance band. The app was driven the same way an operator does it: B-24187 opened from the queue, Blue RSPL and Red RB weighed and confirmed through the UI, Yellow RGB set to 94.2 g; then the last three components confirmed to reach screen 3. The training simulation panel is hidden for the shots (its "Show training simulation" button stays visible under the station screen).

| Evidence | Shows |
|---|---|
| `screen-1-comparison.png` | Screen 1 · Select batch |
| `screen-2-comparison.png` | Screen 2 · Weigh, Remazol Yellow RGB within tolerance |
| `screen-3-comparison.png` | Screen 3 · Confirm & print, after the whole batch |

Verdict key: **Match** = same as the prototype. **Deliberate** = different on purpose, because of an approved requirement or decision. **Difference** = different, not decided anywhere; listed for review.

## 1. Screens

### Screen 1 · Select batch

| Element | Prototype | Implementation | Verdict |
|---|---|---|---|
| Top bar | WeighingMS · STATION 01 · batch crumb · operator chip | WeighingMS · STN-01 · operator chip; no batch crumb until a batch is open | Deliberate: the station id comes from configuration; the crumb shows only when a batch is open (the prototype shows B-24187 on every view) |
| Scan prompt | "Scan a batch card to begin" / "Or touch a row below. Queue received from OrgaTEX at 06:12." | Same text; the time is when the queue was really received | Match (time is live data) |
| Queue columns | Batch, Order, Machine, Fabric / lot, Shade, Comp., Status | Same columns, same order | Match |
| Queue rows | B-24187, B-24188, B-24190, B-24191, fixed in the HTML | The same four batches, read from the OrgaTEX simulator through the API | Match (no data in the UI) |
| Status tags | WEIGHING on B-24187, QUEUED on the rest | RELEASED on B-24187 and B-24188, QUEUED on the others | Match in style; the values are the simulator's statuses (the prototype shows a batch already being weighed) |
| Selected-row highlight | B-24187 row highlighted | No row highlighted until a batch is opened | Difference (minor) |
| Status strip | 3 kg · 32 kg · SCANNER · PRINTER · ORGATEX · LINKED 07:41 (amber) · EN · clock | 3 kg · 32 kg · SCANNER · PRINTER · ORGATEX (green while reachable) · EN · clock | Difference (minor): no "LINKED hh:mm" time after ORGATEX |

### Screen 2 · Weigh

| Element | Prototype | Implementation | Verdict |
|---|---|---|---|
| Recipe rail | Recipe · Teal 4C, B-24187, "2 of 5 components weighed", five components with swatch, code, scale, target, ✓ actual or state | Same layout and values; ✓ 1241.5 and ✓ 385.4 are the weights actually confirmed | Match |
| Component header | Remazol Yellow RGB · DYE-4471 · LOT 2026-0387 · CONTAINER C-12 · TARE 214.0 g | Same | Match |
| Scale badge | Scale selected · 3 kg precision · automatic | Same | Match |
| Readout | Weighed now 94.2 g (green), Still to weigh 0.0 g, Target 94.0 g | Same values, same colour | Match |
| Progress bar | Fill, tolerance band, target line; caption 0 · TOLERANCE ±0.5 g (93.5 – 94.5) · 125.0 g | Same; right-hand caption 125.3 g | Deliberate: bar maximum = target × 4/3 (D-05) instead of the prototype's hand-set 125 g |
| Status line | WITHIN TOLERANCE — PRESS OK TO CONFIRM | Same | Match |
| Keys | OK · Confirm F1, Re-tare F2, Quit F4, Supervisor override | Same keys and labels | Match |
| Supervisor override within tolerance | Enabled | Disabled | Deliberate: the override is offered only when the reading is outside the band (ADR-005) |
| Message line | — | "Scale tared" under the keys (from the re-tare before this component) | Deliberate: operator feedback from story 004 |

### Screen 3 · Confirm & print

| Element | Prototype | Implementation | Verdict |
|---|---|---|---|
| Heading | Batch B-24187 weighed | Same | Match |
| Summary | Components weighed 5 of 5 · All within tolerance YES · Total dispensed 35.322 kg · Elapsed 6 min 41 s · Operator R. Karim · Written to OrgaTEX CONFIRMED 07:48:22 | Same rows; total 35.322 kg; elapsed 10 s (the real time of the automated run); CONFIRMED with the real time | Match (values are live) |
| Note | "Actual consumption posted against the batch. Container released for transport to JET-04." | Same | Match |
| Keys | Print ticket F1 · Next batch F3 | Same | Match |
| Ticket preview | Header, batch block, COMPONENT/TGT/ACT table, ALL WITHIN TOLERANCE, barcode, B-24187 | Same content, produced by the server; date is the real completion time; the barcode is a real Code 128 of B-24187 | Match |
| "Label content is invented." | Shown under the ticket | Not shown | Deliberate: the ticket is now real output |

## 2. Behaviour

| Area | Prototype | Implementation | Verdict | Evidence |
|---|---|---|---|---|
| **States** | Weigh zones under / near / ok / over; OK enabled only in ok | Same four zones, decided on the server; OK only within tolerance. Added states: reading out of range, scale offline, write-back PENDING, printer unavailable | Match, plus the failure states | STEP-22-tolerance-ui.png, STEP-30-failure-tests.md |
| **Interactions** | Touch a queue row; F1/F2/F4 keys; touch any pending component to jump to it | Touch a row or scan the batch card; F1/F2/F4 keys and their touch keys; Quit asks for confirmation; components cannot be chosen out of order | Deliberate: the server fixes the order (one component at a time, in sequence) | STEP-25-confirmation.png, STEP-29 report |
| **Data** | Hard-coded in the HTML | Everything from the API (OrgaTEX, scale and printer simulators, weighing session); nothing written into the UI | Deliberate (project rule) | STEP-19-network.png |
| **Labels** | English, upper-case status text | Same wording, from `client/src/i18n/en.ts` | Match | screens 1–3 |
| **Units** | g with 1 decimal on the 3 kg scale, kg with 3 decimals on the 32 kg scale | Same | Match | STEP-21-scale-switch.png |
| **Tolerance** | Band and caption from per-component values in the HTML | Band, caption and zone from the server's evaluation; same ±0.5 g on Yellow RGB | Match | screen-2-comparison.png, STEP-22-tolerance-ui.png |
| **Overshoot** | Surplus panel proposing to recalculate the remaining components; override sets "OVERRIDE REQUESTED" | Surplus panel with recovery options (remove material, re-tare, quit, supervisor override); no recalculation; override needs a supervisor PIN and marks the line OVR | Deliberate: Workbook Step 24 decision (Option A) and ADR-005 | STEP-24-overshoot-ui.png, STEP-24-overshoot-decision.md |
| **Scale switching** | Badge and units change when Sodium Sulphate is touched | Badge and units change automatically when the sequence reaches Sodium Sulphate (32 kg floor, kg) | Match (triggered by progression, not by touch) | STEP-21-scale-switch.png |
| **Component progression** | OK marks the line done and moves to the next pending one | Same, after the server confirms the weight; the rail shows ✓ actual | Match | STEP-23-five-component-demo.mp4 |
| **Completion** | Fixed summary, "CONFIRMED" always | Summary from the server; write-back can be CONFIRMED or PENDING with Retry | Match, plus the failure path | STEP-26-ui.png |
| **Ticket** | Static preview | Server-rendered preview; print, reprint, retry print when the printer is unavailable | Match, plus printing | STEP-27-ticket-ui.png |

## 3. Findings

No blocking differences. Every difference is either covered by an approved decision (listed as Deliberate) or cosmetic:

1. The queue does not highlight a row before a batch is opened (the prototype highlights B-24187 because it is already being weighed).
2. The status strip shows "ORGATEX" without the prototype's "LINKED hh:mm" time.
3. The station id reads "STN-01" (configured id) where the prototype reads "STATION 01".

None of these is a requirement in the stories, so none was changed. They are listed for the trainer to decide whether a follow-up is wanted.
