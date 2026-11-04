---
intent: 001-assisted-weighing-station
phase: inception
status: requirements-approved
created: 2026-10-26T14:26:38Z
updated: 2026-11-04T07:03:58Z
---

# Requirements: Assisted Dyestuff Weighing Station (WeighingMS)

> **Stage: INTENT — APPROVED at Checkpoint 1 (2026-10-26T14:30:03Z), including the proposed deferrals.**
> **Stage: REQUIREMENTS — APPROVED at Checkpoint 2 (2026-11-04T07:03:58Z).**

## How to read this document

| Part | Contents |
|---|---|
| Part 1 | **Intent** (approved) — problem, users, outcome, scope, sources, integrations |
| Part 2 | **Decisions** taken at the requirements clarifying checkpoint (D-01…D-13) |
| Part 3 | **Confirmed requirements** — FR-1…FR-21 (one per Workbook coverage area, plus supervisor override) |
| Part 4 | **Non-functional requirements** |
| Part 5 | **Assumptions** (BRD A-xx and training T-xx) |
| Part 6 | **Unresolved questions** |
| Part 7 | **Training-only dummy behaviour** (DB-xx) |
| Part 8 | Constraints |

**"Confirmed"** means *confirmed for this training intent* — traceable to the BRD, the supplied prototype, the Workbook, or a decision recorded in Part 2. **Nothing here is confirmed by FCI** (BRD status: draft).

**Source tags:** `BRD FR-xx / BR-xx / IR-xx / NFR-xx` · `UI:<view>` (prototype view 1 Select batch / 2 Weigh / 3 Confirm & print) · `WB-n` (Workbook step) · `D-xx` (Part 2 decision).

**Quantities** are specified in display units; internally they are integer milligrams (data-stack standard). Display precision: **g → 1 decimal**, **kg → 3 decimals** (UI:weigh).

---

# Part 1 — Intent (approved)

## Intent Overview

FCI's dyehouse weighs powder dyestuffs and auxiliaries for every dye batch by hand, against a paper recipe, with nothing recorded (BRD §2, assumption A-13). When a batch fails shade approval, nobody can tell whether the recipe or the weighing was wrong, so errors recur.

**WeighingMS** is a guided weighing-station application that sits **between OrgaTEX and the operator**:

- the batch queue and recipe arrive digitally from OrgaTEX;
- the correct scale is selected automatically per component;
- the operator dispenses **by hand** with live target-vs-actual feedback;
- out-of-tolerance weights cannot be confirmed without authorisation;
- every confirmed weighing is recorded with full traceability;
- actual consumption is written back to OrgaTEX and a weighing ticket is printed.

**WeighingMS does not replace OrgaTEX.** OrgaTEX remains the upstream/downstream production system and the owner of batches and recipes (BRD C-01, C-02, BR-04). WeighingMS does not automate dispensing (BRD §2, C-03).

**This intent delivers a working, demonstrable training implementation** that reproduces the functional experience of the supplied UI/UX prototype, running against **Dummy APIs** that stand in for OrgaTEX, the weighing scales, the barcode scanner and the ticket printer.

**Intent type:** New Feature — green-field.

## Source artifacts

| Source | Role in this intent |
|---|---|
| `docs/brief.md` | BRD v1.1 **draft**. Business problem, objectives, requirements, data model, assumptions A-01…A-15. *Nothing in it is confirmed by FCI.* |
| `docs/customize-weighing-station.html` | **UI/UX reference.** Functional prototype with three views — *1 · Select batch*, *2 · Weigh*, *3 · Confirm & print*. The product must reproduce its functional experience; it is not to be redesigned. Self-described as "not a specification". |
| `Workbook.md` | Training procedure: Dummy API training contract (WB-16), seed scenario (WB-17), demonstration criteria. |
| `memory-bank/standards/*` | Approved tech-stack, data-stack, coding-standards, api-conventions. |

## Users

| User | Role | Interest |
|---|---|---|
| **Weighing operator** — *primary user* | Selects batch, weighs each component, confirms, prints ticket | Faster and less stressful than paper; usable with gloves (BR-20, NFR-07) |
| Dyehouse supervisor | Authorises tolerance overrides | Override authority (BR-13) |
| Lab / QA | Investigates shade failures | Weighed-vs-recipe record per component (BR-14) |
| Store / inventory | Reconciles stock | Actual consumption per lot (BO-04) |
| Trainer / workshop participant | Runs the demo and tests | A complete, repeatable, demonstrable flow |

## Business Goals

| Goal | Success Metric (training implementation) | Priority |
|---|---|---|
| BO-01 Stop out-of-tolerance weighings reaching production | Confirmation impossible outside tolerance without supervisor override — proven by automated boundary tests | Must |
| BO-02 Component-level traceability | 100% of confirmed weighings store target, actual, operator, scale, lot, container, tare, timestamp | Must |
| BO-04 Reconcile actual vs theoretical consumption | Completed batch posts actual consumption to (Dummy) OrgaTEX and it is retrievable there | Must |
| BO-05 Faster shade-failure investigation | A past batch's weighings can be reconstructed from stored records | Should |
| BO-06 Preserve operator throughput (guard) | Full B-24187 batch can be weighed through the UI without dead ends | Should |
| BO-03 Reduce weighing-attributable rework | Not measurable in training | Won't (this intent) |

## Desired Outcome

A running application in which an operator selects **B-24187** (SO-9931 · JET-04 · Teal 4C) from the Dummy OrgaTEX queue, weighs its five components with automatic scale selection and live weight, confirms only within tolerance, completes the batch, writes consumption back to Dummy OrgaTEX and prints a ticket via the Dummy Printer — all covered by automated unit, API and Playwright tests, with failure scenarios demonstrated.

## Scope

### In scope

The 20 Workbook coverage areas (FR-1…FR-20), supervisor override (FR-21), Dummy APIs for OrgaTEX / Scale / Scanner / Printer with training-only simulation controls, automated tests and evidence.

### Out of scope (BRD §5.2)

Dispensing-machine control; container transport; dissolving / liquid dosing / bulk systems; recipe authoring; replacing or modifying OrgaTEX; lab colour matching; procurement; machine-side dyeing control.

### Deferred (approved at Checkpoint 1)

| BRD item | Decision |
|---|---|
| Offline operation + deferred sync (BR-16–18, FR-30–33) | Deferred; OrgaTEX outage → defined safe behaviour only (FR-17, FR-20) |
| Surplus compensation recalculation (FR-21–22) | Not assumed; decided in WB-24 |
| Weighing history search & reporting (FR-29, BR-23) | Deferred (records stored, no reporting UI) |
| Supervisor remote progress view (BR-22) | Deferred |
| Scale calibration enforcement (FR-12, BR-24) | Deferred |
| Multi-language UI (FR-37) | English only; text externalised |
| Ticket reprint (FR-28) | Could |
| 21-key terminal input (IR-17) | F-key hints shown; keyboard shortcuts Could |

## Integrations (training substitutes)

| Real conceptual system | Training substitute | Contract basis |
|---|---|---|
| OrgaTEX MES (SETEX) | **Dummy OrgaTEX API** | WB-16 training contract |
| Weighing scales (3 kg precision, 32 kg floor) | **Dummy Scale API** | WB-16 training contract |
| Barcode scanner | **Dummy Scanner** | Keyboard-wedge emulation (DB-3) |
| Ticket printer | **Dummy Printer API** | WB-16 training contract |

These are **training contracts, not claims about the real interfaces** (BRD A-01, A-04, A-05, A-10 unresolved). Each sits behind an adapter (BRD IR-07). The UI obtains all scenario data through APIs — nothing hard-coded in UI components (Workbook Rule 5).

---

# Part 2 — Decisions (clarifying checkpoint, accepted 2026-11-04T06:56:27Z)

| ID | Gap | Decision |
|---|---|---|
| D-01 | G-01 Scale selection | Configurable rule on component target: **target ≤ 2,000 g → 3 kg precision; target > 2,000 g → 32 kg floor**. Threshold is station configuration, not code. |
| D-02 | G-02 Tolerance | Absolute **±tolerance per component, supplied by the (Dummy) OrgaTEX recipe**. WeighingMS does not derive it. Band is **inclusive** at both limits. |
| D-03 | G-03 Order | **Strict recipe sequence.** Next pending component activates automatically; operator cannot jump ahead. |
| D-04 | G-04 Batch status | QUEUED → RELEASED → WEIGHING → WEIGHED (+ CANCELLED). Only RELEASED (or WEIGHING, to resume) is selectable. Seed: B-24187, B-24188 RELEASED; B-24190, B-24191 QUEUED. |
| D-05 | G-05 Progress bar | Display-only: bar max = **target × 4/3**; **near** zone = ≥ 90% of target and below lower tolerance limit. |
| D-06 | G-06a Re-tare | Tares the scale, resets weighed-now to 0 for the current component, logged; only before confirmation. |
| D-07 | G-06b Quit | After confirm prompt: abandons the in-progress component (unconfirmed weight discarded, ABANDON event logged), returns to the batch queue; confirmed components retained; batch resumable. |
| D-08 | G-06c Supervisor override | Only while weight is outside tolerance; requires supervisor PIN + mandatory reason; record result `OVERRIDDEN` with authoriser and reason. Overshoot *resolution* rule decided in WB-24. |
| D-09 | Identity verification | **Should**: scan dyestuff code before dispensing; mismatch blocks confirmation; match shows "✓ verified". |
| D-10 | Lot & container source | Lot from Dummy OrgaTEX lot data (scan capture deferred). Container + tare from WeighingMS container master. |
| D-11 | G-08 Data glitch | Blue RSPL code is **DYE-1180**. |
| D-12 | Operator / supervisor identity | Operator chosen from seeded list at session start (default "R. Karim · Shift A"); seeded supervisor with training PIN. |
| D-13 | Failure behaviour | Scale offline → "SCALE OFFLINE", confirm disabled, detected ≤ 2 s. Scanner offline → touch still works, strip shows fault. OrgaTEX down at write-back → batch complete locally, "Written to OrgaTEX: PENDING", idempotent Retry. Printer down → error + Retry, batch remains complete. |

---

# Part 3 — Confirmed Requirements

### Training scenario reference (seed, from UI:weigh — see DB-2)

| Seq | Component | Code | Target | ±Tol | Range | Scale (D-01) | Lot | Container | Tare |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Remazol Brill. Blue RSPL | DYE-1180 | 1240.0 g | 6.0 g | 1234.0–1246.0 g | 3 kg precision | 2026-0341 | C-09 | 214 g |
| 2 | Remazol Red RB | DYE-2204 | 386.0 g | 2.0 g | 384.0–388.0 g | 3 kg precision | 2026-0298 | C-11 | 214 g |
| 3 | Remazol Yellow RGB | DYE-4471 | 94.0 g | 0.5 g | 93.5–94.5 g | 3 kg precision | 2026-0387 | C-12 | 214 g |
| 4 | Sodium Sulphate | AUX-0101 | 24.000 kg | 0.120 kg | 23.880–24.120 kg | 32 kg floor | 2026-0112 | D-03 | 1.850 kg |
| 5 | Soda Ash | AUX-0107 | 9.600 kg | 0.048 kg | 9.552–9.648 kg | 32 kg floor | 2026-0155 | D-05 | 1.850 kg |

---

## FR-1: Batch queue

- **Description**: The Select-batch screen displays the batch queue for station STN-01, obtained from the OrgaTEX gateway (`GET /api/batches`). Columns: Batch, Order, Machine, Fabric / lot, Shade, Comp. (component count), Status. Shows the time the queue was received from OrgaTEX. No batch data is embedded in the UI.
- **Acceptance Criteria**:
  1. With the seed loaded, the queue shows B-24187, B-24188, B-24190, B-24191 with the prototype's values (e.g. B-24187 · SO-9931 · JET-04 · 100% CTN knit · 480 kg · Teal 4C · 5).
  2. Each row shows its status tag (RELEASED / QUEUED / WEIGHING / WEIGHED).
  3. "Queue received from OrgaTEX at hh:mm" reflects the time of the last successful fetch.
  4. Removing a batch from the dummy seed removes it from the UI without a code change (proves no hard-coding).
- **Priority**: Must
- **Source**: BRD FR-01, FR-04, BR-01 · UI:queue · WB-19 · D-04 · Assumption A-01

## FR-2: Batch selection

- **Description**: The operator selects a batch by touching its row **or** scanning its batch barcode (dummy scanner). Only batches in RELEASED status, or WEIGHING (resume), may be selected. On selection WeighingMS fetches the batch (`GET /api/batches/:batchId`) and recipe, sets status WEIGHING, starts (or resumes) a weighing session, and opens the Weigh screen. Top bar shows `BATCH · ORDER · MACHINE`.
- **Acceptance Criteria**:
  1. Touching B-24187 → `GET /api/batches/B-24187` then `GET /api/batches/B-24187/recipe` are called, and the Weigh screen opens with top bar "BATCH B-24187 · ORDER SO-9931 · MACHINE JET-04".
  2. Scanning code `B-24187` has the same effect as touching the row.
  3. Selecting a QUEUED batch (B-24190) is refused with reason "Batch not released" (`409 BATCH_NOT_RELEASED`); no session is started.
  4. Scanning an unknown code shows "Batch not found"; the queue remains.
  5. After selection the batch shows status WEIGHING in the queue.
  6. Re-selecting a WEIGHING batch resumes at the first unconfirmed component with confirmed components retained.
- **Priority**: Must
- **Source**: BRD FR-02, FR-03, BR-02, BR-03 · UI:queue · WB-19 · D-04, D-07 · A-01, A-10

## FR-3: Recipe loading

- **Description**: On batch selection the recipe and its components are loaded from the OrgaTEX gateway (`GET /api/batches/:batchId/recipe`): sequence, dyestuff (name, code, colour), target quantity, unit (g/kg), tolerance, lot. The recipe rail shows "Recipe · {shade}", the batch ID, and "{n} of {total} components weighed".
- **Acceptance Criteria**:
  1. B-24187 loads exactly the five components in the scenario table, in sequence 1–5.
  2. Rail header reads "Recipe · Teal 4C", "B-24187", "0 of 5 components weighed" for a fresh session.
  3. Recipe is displayed within 3 s of selection (NFR-2).
  4. Recipe data is read-only in WeighingMS (no edit controls; no write to the recipe).
- **Priority**: Must
- **Source**: BRD FR-05, BR-04, C-01 · UI:weigh (rail) · WB-17, WB-19 · A-01

## FR-4: Component identification

- **Description**: Each component is identifiable by name, dyestuff code, colour swatch and scale class in the rail, and by name plus meta line in the weighing header. Before dispensing, the operator may verify the dyestuff by scanning its code (D-09).
- **Acceptance Criteria**:
  1. Rail row shows swatch colour, name, `{code} · {scale}`, target with unit, and state label (✓ actual / WEIGHING / PENDING).
  2. Active component header shows name (e.g. "Remazol Yellow RGB") and meta "DYE-4471 · LOT 2026-0387 · CONTAINER C-12 · TARE 214.0 g".
  3. *(Should)* Scanning the matching code (DYE-4471) marks the component "✓ verified".
  4. *(Should)* Scanning a non-matching code shows "Wrong dyestuff — expected DYE-4471" and Confirm stays disabled until the correct code is scanned.
- **Priority**: Must (1–2), Should (3–4)
- **Source**: BRD FR-06, FR-09, BR-10 · UI:weigh · D-09, D-11 · A-10

## FR-5: Dyestuff lot

- **Description**: The lot being consumed for each component is shown in the weighing header and recorded on the weighing record. Lot data comes from the OrgaTEX gateway (D-10).
- **Acceptance Criteria**:
  1. Yellow RGB shows "LOT 2026-0387"; other components show their seeded lot.
  2. Every confirmed weighing record stores the lot ID.
  3. The consumption write-back includes the lot per component.
- **Priority**: Must
- **Source**: BRD FR-10, BR-11 · UI:weigh · D-10 · A-09

## FR-6: Container

- **Description**: Each component is weighed into an identified container from the WeighingMS container master. The container ID is shown in the header and recorded.
- **Acceptance Criteria**:
  1. Yellow RGB shows "CONTAINER C-12"; Sodium Sulphate shows "CONTAINER D-03".
  2. Every confirmed weighing record stores the container ID.
- **Priority**: Must
- **Source**: BRD FR-11, §9.2 CONTAINER · UI:weigh · D-10 · A-09

## FR-7: Tare

- **Description**: The container's tare is applied so that "Weighed now" shows net weight. When a component becomes active, WeighingMS issues a tare command to the selected scale (`POST /api/scales/:scaleId/tare`) with the empty container on it. **Re-tare** repeats this and resets weighed-now to 0 for the current component (D-06).
- **Acceptance Criteria**:
  1. Header shows the container tare in the component's unit (214.0 g; 1.850 kg).
  2. After tare, weighed-now reads 0.0 g (or 0.000 kg).
  3. Pressing Re-tare (F2) calls the tare endpoint, resets weighed-now to 0, and logs a RETARE audit event.
  4. Re-tare is unavailable for a confirmed component.
  5. The weighing record stores the tare value applied.
- **Priority**: Must
- **Source**: BRD FR-11, IR-12 · UI:weigh (Re-tare F2) · WB-20, WB-30 · D-06

## FR-8: Scale selection

- **Description**: WeighingMS selects the scale for each component automatically using the configured rule (D-01): target ≤ 2,000 g → **3 kg precision**; target > 2,000 g → **32 kg floor**. The scale badge shows "Scale selected · {scale} · automatic". Units follow the component (g / kg).
- **Acceptance Criteria**:
  1. Blue RSPL, Red RB, Yellow RGB → "3 kg precision", units g.
  2. Sodium Sulphate, Soda Ash → "32 kg floor", units kg.
  3. Advancing from Yellow RGB to Sodium Sulphate switches the badge, units, readouts and live-weight source to the 32 kg scale.
  4. Boundary: a target of exactly 2,000 g → 3 kg; 2,000.1 g → 32 kg (unit test).
  5. Changing the threshold in configuration changes selection without code change.
- **Priority**: Must
- **Source**: BRD FR-07, BR-05 · UI:weigh (scale badge, Sodium Sulphate switch) · WB-21 · D-01 · A-06

## FR-9: Live weight

- **Description**: "Weighed now" shows the current net weight from the selected scale (`GET /api/scales/:scaleId/weight`), refreshed continuously (≥ 10 readings/s). The readout, progress fill and status line are coloured by zone: under (neutral), near (amber), ok (green), over (red).
- **Acceptance Criteria**:
  1. While the dummy scale's weight changes, the readout updates continuously (no manual refresh).
  2. Value shown in the component's unit and precision (e.g. "93.8 g", "23.980 kg").
  3. Zone colouring matches: < 90% target → under; ≥ 90% and < lower limit → near; within band → ok; > upper limit → over.
  4. Readings come only from the Scale API (no client-side weight generation).
- **Priority**: Must
- **Source**: BRD FR-13, FR-16, FR-17, BR-06, IR-10 · UI:weigh · WB-21 · D-05 · A-05

## FR-10: Target quantity

- **Description**: The active component's target quantity, from the recipe, is shown in the "Target" cell and marked on the progress bar as a target line.
- **Acceptance Criteria**:
  1. Yellow RGB shows "Target 94.0 g"; Sodium Sulphate "24.000 kg".
  2. Target line position = target ÷ bar max (D-05).
  3. Target is never editable by the operator.
- **Priority**: Must
- **Source**: BRD FR-14, BR-04 · UI:weigh

## FR-11: Remaining quantity

- **Description**: "Still to weigh" = max(0, target − weighed now). A progress bar shows weighed-now against bar max (target × 4/3) with the tolerance band highlighted, and a caption "0 … TOLERANCE ±x (lo – hi) … max". Status line: "DISPENSE — {remaining} REMAINING" (under/near), "WITHIN TOLERANCE — PRESS OK TO CONFIRM" (ok), "OVER TOLERANCE — SURPLUS +{surplus}" (over).
- **Acceptance Criteria**:
  1. Yellow RGB at 60.0 g → still-to-weigh 34.0 g; status "DISPENSE — 34.0 g REMAINING".
  2. At or above target, still-to-weigh shows 0.0 g (never negative).
  3. Bar max for Yellow RGB = 125.3 g (94.0 × 4/3), fill capped at 100%.
  4. Caption shows "TOLERANCE ±0.5 g (93.5 – 94.5)".
- **Priority**: Must
- **Source**: BRD FR-14, FR-15 · UI:weigh · D-05

## FR-12: Tolerance

- **Description**: Each component carries an absolute ± tolerance from the recipe (D-02). Valid range = [target − tol, target + tol], **inclusive**. Evaluation uses integer-milligram arithmetic.
- **Acceptance Criteria** (Yellow RGB, 94.0 g ± 0.5 g):
  1. 93.4 g → under — **cannot confirm**
  2. 93.5 g → ok — **can confirm**
  3. 94.0 g → ok — **can confirm**
  4. 94.5 g → ok — **can confirm**
  5. 94.6 g → over — **cannot confirm**
  6. Equivalent boundary tests pass for a kg component (Sodium Sulphate 23.880 / 24.120 kg).
- **Priority**: Must
- **Source**: BRD FR-15, FR-18, BR-07, BR-09, NFR-16 · UI:weigh · WB-22 · D-02 · A-07

## FR-13: Confirmation

- **Description**: **OK · Confirm (F1)** is enabled only while the live weight is within tolerance (or after an approved override, FR-21) and the scale is online. Confirming records an immutable weighing record: actual weight, target, tolerance min/max (snapshot), operator, component, dyestuff code, lot, container, tare, scale, timestamp, result (`IN_TOLERANCE` / `OVERRIDDEN`). The server re-validates tolerance; a client-side bypass is rejected.
- **Acceptance Criteria**:
  1. Confirm is disabled at 93.4 g and 94.6 g; enabled at 93.5, 94.0, 94.5 g.
  2. Confirming at 94.2 g creates a record with all fields listed above (evidence WB-25 `STEP-25-transaction.json`).
  3. A direct API confirmation outside tolerance without override → `422 OUT_OF_TOLERANCE`; no record created.
  4. Confirm is disabled while the scale is offline.
  5. A confirmed record cannot be modified (no update endpoint; DB insert-only).
- **Priority**: Must
- **Source**: BRD FR-18, FR-25, BR-07, BR-11, DR-02 · UI:weigh (OK F1) · WB-25 · A-09

## FR-14: Overshoot

- **Description**: When the live weight exceeds the upper tolerance limit, WeighingMS detects an overshoot, calculates the surplus (weighed − target, and % of target), shows the over state (red readout/bar, status "OVER TOLERANCE — SURPLUS +x") and an overshoot panel, and blocks normal confirmation. **The resolution rule (e.g. remove-and-reweigh, override, compensation) is not decided here — it is decided and recorded in WB-24.** Until then, the available recovery actions are: remove material until within tolerance, Re-tare/restart, Quit, or Supervisor override (FR-21).
- **Acceptance Criteria**:
  1. Yellow RGB at 96.4 g → status "OVER TOLERANCE — SURPLUS +2.4 g"; panel shows "Surplus +2.4 g (+2.6%) — over tolerance".
  2. Confirm is disabled in the over state.
  3. Reducing the weight back into the band re-enables Confirm and hides the panel.
  4. No automatic recalculation of other components' targets occurs (pending WB-24).
- **Priority**: Must (detection & blocking); resolution rule → WB-24
- **Source**: BRD FR-17, FR-20, BR-08 · UI:weigh (surplus panel) · WB-24 · A-08 · G-07

## FR-15: Component progression

- **Description**: Components are weighed strictly in recipe sequence (D-03). Rail states: completed (dimmed, "✓ {actual}"), active (highlighted, "WEIGHING"), pending ("PENDING"). After confirmation the next pending component becomes active automatically and its scale/tare are set up. **Quit (F4)** abandons the in-progress component and returns to the batch queue (D-07).
- **Acceptance Criteria**:
  1. Fresh session: Blue RSPL active, others pending.
  2. Confirming Blue → Blue done with "✓ 1241.5"; Red RB active; header "1 of 5 components weighed".
  3. Touching a pending row that is not next does not change the active component.
  4. Order Blue → Red → Yellow → Sodium Sulphate → Soda Ash is enforced server-side (confirming out of sequence → `409`).
  5. Quit asks for confirmation; on yes, the unconfirmed weight is discarded, an ABANDON event is logged, the queue is shown, and the batch remains WEIGHING with confirmed components retained.
- **Priority**: Must
- **Source**: BRD FR-06, FR-19 · UI:weigh (rail, Quit F4) · WB-23, WB-30 · D-03, D-07

## FR-16: Batch completion

- **Description**: A batch completes only when every component has a confirmed record. On completion WeighingMS shows the Confirm & print screen: "Batch {id} weighed", Components weighed (5 of 5), All within tolerance (YES / NO-with-overrides), Total dispensed (sum of actuals, kg, 3 dp), Elapsed (session start → completion), Operator, Written to OrgaTEX (status + time). **Next batch (F3)** returns to the queue.
- **Acceptance Criteria**:
  1. Confirming the 5th component opens the completion screen automatically.
  2. With the prototype's actuals (1241.5 g, 385.4 g, 94.2 g, 23.980 kg, 9.621 kg) total dispensed = **35.322 kg**.
  3. A completion request with fewer than 5 confirmed components → `409 BATCH_INCOMPLETE`; batch status unchanged.
  4. "All within tolerance" shows NO if any record is `OVERRIDDEN`.
  5. Next batch returns to the queue, where B-24187 shows WEIGHED.
- **Priority**: Must
- **Source**: BRD FR-26 (trigger), §6.2 · UI:done · WB-23, WB-26, WB-30

## FR-17: OrgaTEX write-back

- **Description**: On batch completion WeighingMS posts actual consumption to the OrgaTEX gateway (`POST /api/batches/:batchId/consumption`) with one line per component (component, dyestuff code, lot, target, actual, unit, scale, result) plus session, operator and completion time, using an `Idempotency-Key`. On success, batch status becomes WEIGHED and the UI shows "Written to OrgaTEX · CONFIRMED hh:mm:ss". On failure, see FR-20.
- **Acceptance Criteria**:
  1. Completing B-24187 issues exactly one `POST /api/batches/B-24187/consumption` → `200 OK`.
  2. The Dummy OrgaTEX stores the consumption record and it is retrievable (evidence WB-26).
  3. Re-sending the same request (same Idempotency-Key) returns the original result and creates no duplicate.
  4. UI shows "CONFIRMED" with the server-confirmed time.
  5. The payload is a **training contract** — no claim about the real OrgaTEX interface.
- **Priority**: Must
- **Source**: BRD FR-26, BR-12, IR-05, IR-06, IR-08 · UI:done · WB-16, WB-26 · A-02

## FR-18: Ticket generation

- **Description**: From the completion screen the operator prints a weighing ticket via the printer gateway (`POST /api/tickets`). Ticket content (from the prototype): header "FCI DYEING — WEIGHING TICKET"; Batch, Order, Machine, Shade, Date (yyyy-mm-dd hh:mm), Operator; a line per component with short name, target and actual in its unit; "ALL WITHIN TOLERANCE" (or an override notice); a barcode of the batch ID and the batch ID text. A print preview is shown on screen.
- **Acceptance Criteria**:
  1. Print ticket (F1) → `POST /api/tickets` → `201 Created`, returning ticket ID and rendered content.
  2. Preview shows all fields above with B-24187 values (e.g. "Yellow RGB 94.0 94.2 g").
  3. The ticket barcode encodes "B-24187".
  4. Ticket content is generated from stored weighing records, not from UI state.
  5. *(Could)* Reprint marked "REPRINT".
- **Priority**: Must (1–4), Could (5)
- **Source**: BRD FR-27, FR-28, BR-15, IR-16 · UI:done (ticket) · WB-27 · A-04

## FR-19: Operator traceability

- **Description**: An operator is identified at session start (D-12) and shown in the top bar ("Operator R. Karim · Shift A"). Every confirmed weighing, override, re-tare, quit/abandon, write-back and ticket is attributable to an operator (and supervisor where applicable) with a timestamp. A batch's full weighing history is retrievable via API.
- **Acceptance Criteria**:
  1. The top bar shows the selected operator for the whole session.
  2. Every weighing record has operator ID and confirmation timestamp.
  3. `GET` of a batch's weighing records returns, for each component: target, actual, operator, scale, lot, container, tare, timestamp, result.
  4. Audit events exist for RETARE, ABANDON, OVERRIDE, WRITE_BACK, TICKET.
- **Priority**: Must
- **Source**: BRD FR-25, FR-34, FR-36, BR-11, BR-14, BR-19 · UI:topbar · WB-25 · D-12 · A-09

## FR-20: Device and integration failure

- **Description**: The status strip continuously shows SCALE 3 kg, SCALE 32 kg, SCANNER, PRINTER and ORGATEX state. Each failure has defined, safe behaviour (D-13).
- **Acceptance Criteria**:
  1. **Scale unavailable**: within 2 s the strip dot turns red, the readout shows "SCALE OFFLINE", Confirm is disabled; recovery restores live weight without losing the component.
  2. **Scanner unavailable**: strip shows the fault; batch selection by touch still works.
  3. **Printer unavailable**: Print ticket shows "Printer unavailable" with Retry; the batch remains complete and consumption is unaffected.
  4. **OrgaTEX unavailable — queue**: queue screen shows "OrgaTEX unavailable" with Retry; no stale data presented as current.
  5. **OrgaTEX unavailable — write-back**: batch stays complete locally; UI shows "Written to OrgaTEX: PENDING" with Retry; a successful retry posts exactly once.
  6. API errors follow `503 {SCALE|PRINTER|ORGATEX}_UNAVAILABLE`.
- **Priority**: Must
- **Source**: BRD IR-09, IR-13, IR-18, FR-32 · UI:strip · WB-30 · D-13 · A-03

## FR-21: Supervisor override

- **Description**: While the live weight is outside tolerance, **Supervisor override** lets a supervisor authorise confirmation by entering their PIN and a mandatory reason (D-08). The resulting record has result `OVERRIDDEN`, authorising supervisor, reason and time. Status line shows "OVERRIDE REQUESTED — AWAITING SUPERVISOR" while pending.
- **Acceptance Criteria**:
  1. Override is not offered while weight is within tolerance.
  2. Wrong PIN → refused; no record.
  3. Empty reason → refused.
  4. Correct PIN + reason → Confirm proceeds; record result `OVERRIDDEN` with supervisor ID and reason; OVERRIDE audit event.
  5. The PIN is never logged or returned by any API.
- **Priority**: Must
- **Source**: BRD FR-23, FR-24, FR-35, BR-07, BR-13 · UI:weigh (Supervisor override) · D-08 · A-08 · T-03

---

# Part 4 — Non-Functional Requirements

### Performance

| ID | Requirement | Metric | Target | Source |
|---|---|---|---|---|
| NFR-1 | Live weight responsiveness | Scale reading → display | ≤ 200 ms; polling ≥ 10 Hz | BRD NFR-01, IR-10 |
| NFR-2 | Recipe load | Batch selection → recipe displayed | ≤ 3 s | BRD NFR-02, AC-01 |

### Reliability & Data Integrity

| ID | Requirement | Metric | Target | Source |
|---|---|---|---|---|
| NFR-3 | Durable confirmation | Confirmed record survives process kill immediately after `200` | 100% (committed DB transaction) | BRD NFR-05 |
| NFR-4 | Resumable session | Restart mid-batch → resume at in-progress component | Confirmed components retained | BRD NFR-06 |
| NFR-5 | Idempotent write-back | Duplicate consumption posts | 0 | BRD IR-08 |
| NFR-6 | Fixed-point quantities | Floating point in weight/tolerance logic | None (integer mg) | BRD NFR-16 |
| NFR-7 | Immutable records | Updates to confirmed records / audit events | None | BRD DR-02, NFR-13 |

### Usability

| ID | Requirement | Metric | Target | Source |
|---|---|---|---|---|
| NFR-8 | Gloved operation | Primary action key size | ≥ 15 mm (prototype keys ≥ 62 px high) | BRD NFR-07 |
| NFR-9 | Legibility | Live readout | Large readout as prototype (≈52 px) | BRD NFR-08 |
| NFR-10 | Prototype fidelity | Screens, labels, units, states vs prototype | Pass WB-28 comparison | WB-28 |
| NFR-11 | Function keys | F-key hints | F1 OK, F2 Re-tare, F4 Quit, F1 Print, F3 Next | UI · BRD IR-17 |

### Security (training-grade)

| ID | Requirement | Metric | Target | Source |
|---|---|---|---|---|
| NFR-12 | Privileged actions | Override without valid supervisor PIN | Impossible | BRD NFR-12, FR-35 |
| NFR-13 | Secret handling | PIN in logs / API responses | Never | coding-standards |

### Maintainability & Localisation

| ID | Requirement | Metric | Target | Source |
|---|---|---|---|---|
| NFR-14 | Swappable integrations | Code changed to replace a dummy with a real adapter | Adapter + provider binding only | BRD IR-07 |
| NFR-15 | Configuration | Scale threshold, station, ticket header | Changeable without code change | BRD NFR-14 |
| NFR-16 | Externalised text | Operator-facing strings | 100% in a resource file (English) | BRD NFR-11 |

### Testability

| ID | Requirement | Metric | Target | Source |
|---|---|---|---|---|
| NFR-17 | Automated coverage | Domain rules branch coverage | 100%; server ≥ 80% | coding-standards |
| NFR-18 | E2E | Full B-24187 flow + failure scenarios in Playwright | Pass | WB-29, WB-30 |

### Scalability

Single station (STN-01), single site, single operator session at a time (A-11). No concurrency targets.

---

# Part 5 — Assumptions

### BRD assumptions (unconfirmed by FCI)

| ID | Assumption | Risk if Invalid | Mitigation in this intent | Affects |
|---|---|---|---|---|
| A-01 | OrgaTEX exposes batches, recipes, tolerances, dyestuffs | **Severe** | Dummy OrgaTEX behind adapter | FR-1–3, FR-12 |
| A-02 | OrgaTEX accepts consumption write-back | **Severe** | Dummy write-back behind adapter | FR-17 |
| A-03 | Offline + sync wanted | Moderate | Deferred; safe failure only | FR-20 |
| A-04 | Ticket printer present; content defined by FCI | Low | Prototype ticket content | FR-18 |
| A-05 | Scales stream ≥ 10 Hz with stability flag | **Severe** | Dummy scale streams | FR-9 |
| A-06 | Rule-based scale selection | Moderate | D-01 configurable threshold | FR-8 |
| A-07 | Per-component tolerance from OrgaTEX | Moderate | D-02 | FR-12 |
| A-08 | Surplus compensation = proportional recalculation | **High** | Not assumed; WB-24 decision | FR-14, FR-21 |
| A-09 | Per-operator traceability; lots captured | Moderate | FR-19, FR-5 | FR-5, FR-13, FR-19 |
| A-10 | Barcoded dyestuffs; English; 21-key mirrors touch | Moderate | Dummy scanner; English; F-key hints | FR-2, FR-4 |
| A-11 | One station, one site | Low | STN-01 | All |
| A-12 | Powders only | Moderate | Powders only | FR-3 |
| A-13 | As-is is paper-based | High (business case) | Not testable | — |
| A-14 | Baselines set later | Low | Not measured | BO-06 |
| A-15 | Volume fits one station | Moderate | Not measured | — |

### Training-implementation assumptions

| ID | Assumption | Risk if Invalid | Mitigation |
|---|---|---|---|
| T-01 | Seed scenario values come from the prototype | Scenario mismatch | WB-17 cross-check |
| T-02 | Dummy scale weight driven by training-only simulation controls | Demo not repeatable | `/api/_sim` (DB-4) |
| T-03 | Supervisor authorisation uses a dummy PIN | Not production security | Documented as training-only |
| T-04 | Operator chosen from seeded list | Real identification unknown (Q37) | Seeded operators |
| T-05 | Confirmation uses the latest reading; the stability flag is displayed but does not gate confirmation (prototype behaviour) | Real scales may require stable reading | Open question U-07 |
| T-06 | Ticket barcode uses Code 128 | Real symbology unknown (Q18) | Printer adapter isolates it |

---

# Part 6 — Unresolved Questions

### Carried from the BRD / prototype pins (owner: FCI)

| ID | Question | Owner | Due | Interim handling |
|---|---|---|---|---|
| Q6–Q10 | Does an OrgaTEX interface exist; what can be read? | FCI / SETEX | Before PRD | Dummy OrgaTEX |
| Q11–Q13 | Can consumption be written back; offline behaviour? | FCI / SETEX | Before PRD | Dummy; safe failure |
| Q15 | Scale models, protocol, threshold, boundary behaviour | FCI | Before PRD | D-01 |
| Q16 | Continuous weight or stabilised only? | FCI | Before PRD | Dummy streams |
| Q18 | Printer and label content | FCI | Before PRD | Prototype ticket; T-06 |
| Q24 | How tolerances are defined, by whom | FCI | Before PRD | D-02 |
| Q25–Q26 | Meaning of surplus compensation; non-compensable case | FCI | Before PRD | **WB-24 decision** |
| Q28–Q29 | Lot capture; container identity and tare | FCI | Before PRD | D-10 |
| Q33 | Override authority, logging, approval | FCI | Before PRD | D-08 |
| Q35 | Interface language | FCI | Before PRD | English |
| Q37 | Operator login; per-operator traceability | FCI | Before PRD | D-12 |

### Raised during requirements (owner: team)

| ID | Question | Owner | Due | Interim handling |
|---|---|---|---|---|
| U-01 | Overshoot training rule (G-07) | Team | WB-24 | Detect + block; override available |
| U-02 | Should under-tolerance weights also be overridable, or only over? | Team | WB-24 | D-08: any out-of-tolerance |
| U-03 | Write-back timing: on completion only, or per component? | FCI | Before PRD | On completion (BRD FR-26) |
| U-04 | Does a printer failure block "Next batch"? | Team | Construction | No — ticket retryable |
| U-05 | Elapsed-time definition (session start vs first tare) | Team | Construction | Session start → completion |
| U-06 | Should IR-06 status updates be a separate call from consumption? | FCI | Before PRD | Training: consumption post sets WEIGHED |
| U-07 | Must confirmation require a *stable* reading? | FCI | Before PRD | T-05 (not gating) |
| U-08 | Is "surplus" measured above target (prototype L771) or above tolerance max (BRD glossary)? | Team | WB-24 | Raised in UI analysis; decide in WB-24 |
| U-09 | Behaviour for negative weight (container lifted) or weight beyond scale capacity | Team | Construction | Display value; treat as not confirmable |

---

# Part 7 — Training-only Dummy Behaviour

These behaviours exist **only** to make the training implementation demonstrable and testable. They are **not** requirements on the real systems and make **no claim** about real OrgaTEX, scale, scanner or printer interfaces.

### DB-1: Dummy OrgaTEX API (WB-16 training contract)

- `GET /api/batches` — queue for STN-01 (`{ items: [...] }`).
- `GET /api/batches/:batchId` — batch header (order, machine, fabric, weight, shade, status, released time).
- `GET /api/batches/:batchId/recipe` — components with sequence, dyestuff (name, code, colour), `targetMg`, `uom`, `toleranceMg`, lot.
- `POST /api/batches/:batchId/consumption` — accepts consumption lines with `Idempotency-Key`; stores them in the `orgatex` schema; sets batch WEIGHED; returns `200`.
- Status transition to WEIGHING on selection is applied through the same gateway (training mechanism, see U-06).

### DB-2: Seed scenario

- Batches B-24187 (RELEASED), B-24188 (RELEASED), B-24190 (QUEUED), B-24191 (QUEUED) with the prototype's order, machine, fabric, shade and component counts.
- B-24187 recipe = scenario table (Part 3). Other batches' recipes are seeded plausibly (B-24188 mirrors Teal 4C; B-24190 has 7 components; B-24191 has 4).
- Containers C-09, C-11, C-12 (214 g), D-03, D-05 (1.850 kg); scales `scale-3kg` (3 kg precision) and `scale-32kg` (32 kg floor); operator R. Karim (Shift A); one supervisor with training PIN.
- A single JSON source file drives the seed (WB-17 evidence `STEP-17-dummy-data.json`).
- A training reset restores the scenario.

### DB-3: Dummy Scanner

- Emulates a keyboard-wedge scanner (BRD IR-15): a scanned code is delivered to the UI as a code + Enter.
- Training control injects a scan (e.g. `B-24187`, `DYE-4471`).
- Scanner status (online/offline) is available to the status strip.

### DB-4: Dummy Scale API (WB-16 training contract)

- `GET /api/scales` — list with class, capacity, resolution.
- `GET /api/scales/:scaleId/status` — online/offline, stable flag.
- `GET /api/scales/:scaleId/weight` — current net weight (`weightMg`), stable flag, timestamp.
- `POST /api/scales/:scaleId/tare` — zero the scale.
- Training controls under `/api/_sim/…`: *simulate dispense* (weight ramps up fast then eases toward a landing value, mirroring the prototype), *simulate overshoot*, *set exact weight* (for boundary tests 93.4 / 93.5 / 94.0 / 94.5 / 94.6 g), *remove material*.

### DB-5: Dummy Printer API (WB-16 training contract)

- `POST /api/tickets` — accepts the ticket, stores it, returns ticket ID and rendered content for preview (`201`).
- Printer status available to the status strip.

### DB-6: Fault injection

- Training controls under `/api/_sim/…` to make the 3 kg scale, 32 kg scale, scanner, printer or OrgaTEX unavailable and to restore them — used by WB-30 failure tests.
- Production-path WeighingMS logic never calls `/api/_sim`.

### DB-7: Simulation panel in the UI

- A training-only control bar (like the prototype's "Simulate dispense / Simulate overshoot / Reset") calls the `/api/_sim` endpoints. It is visually separated from the operator HMI and can be hidden.

---

# Part 8 — Constraints

### Technical Constraints

**Project-wide standards**: loaded from `memory-bank/standards/` (tech-stack, data-stack, coding-standards, api-conventions).

**Intent-specific constraints**:

- Reproduce the supplied prototype's functional experience; do not redesign it.
- Do not copy the prototype's JavaScript implementation (WB-20); build from these requirements.
- All external systems accessed only via Dummy APIs behind adapters.
- No scenario data hard-coded in UI components.

### Business Constraints

- C-01 / C-02: OrgaTEX remains the source of truth; WeighingMS never modifies it beyond posting consumption / weighing status.
- C-03: no connection to dispensing machinery.
- C-05: operators may have limited computer literacy.
- The BRD is an unagreed draft; every dependent requirement cites its assumption.

---

## Requirements Quality Checklist

- [x] All requirements are testable (numbered acceptance criteria)
- [x] Acceptance criteria are binary (pass/fail)
- [x] NFRs have specific metrics and targets
- [x] Dependencies (APIs, assumptions) identified per requirement
- [x] Constraints documented
- [x] Assumptions stated and risks assessed
- [x] Confirmed / assumptions / unresolved / training-only separated
