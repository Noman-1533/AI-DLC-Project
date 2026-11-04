---
intent: 001-assisted-weighing-station
artifact: ui-analysis
source: docs/customize-weighing-station.html
status: draft
created: 2026-11-04T09:31:25Z
---

# UI/UX Analysis: `customize-weighing-station.html`

The prototype is analysed as a **functional prototype**, not a picture. It is **not redesigned** here. Every finding cites its location as `L<line>` in `docs/customize-weighing-station.html`, and is mapped to the approved requirements (FR-x / NFR-x / D-xx) where one exists.

> The prototype describes itself as *"Not a specification. Values, layout and terminology are our assumptions"* (L419) and *"exists to make three assumptions falsifiable: continuous weight, surplus compensation means recalculating the remainder, one operator weighs one component at a time"* (L644–648).

---

## 1. Screen Inventory

| # | Screen / region | Prototype location | Purpose | Product status | Requirements |
|---|---|---|---|---|---|
| S0 | **Training control bar** (Screen selector, Simulate dispense, Simulate overshoot, Reset, Show question pins) | L422–434 | Mockup demo controls | **Training-only** → simulation panel, visually separate (DB-7). Screen selector and pins are **not** product features | DB-7 |
| S1 | **Device frame** "15″ INDUSTRIAL TOUCH TERMINAL" | L148–159, L437 | Depicts the station HMI | Product HMI region; frame is decorative | NFR-8, NFR-9 |
| S2 | **Top bar** (persistent) | L440–445 | Station, batch context, operator | Product | FR-2, FR-19 |
| V1 | **1 · Select batch** (`#v-queue`) | L448–487 | Scan prompt + batch queue table | Product | FR-1, FR-2 |
| V2 | **2 · Weigh** (`#v-weigh`) | L490–564 | Recipe rail + weighing stage | Product (core) | FR-3…FR-15, FR-21 |
| V3 | **3 · Confirm & print** (`#v-done`) | L567–616 | Completion summary, write-back status, ticket | Product | FR-16, FR-17, FR-18 |
| S3 | **Status strip** (persistent) | L618–627 | Device / integration status, language, clock | Product | FR-20 |
| S4 | **Notes panel** (meeting guide, pinned questions) | L633–665 | Facilitator notes | **Not product** — source of questions | — |

---

## 2. UI Component Inventory

### 2.1 Persistent

| Component | Location | Content / behaviour | Req |
|---|---|---|---|
| Brandmark | L441 | "WeighingMS" + "STATION 01" | FR-19 (station) |
| Batch crumb | L442 | `BATCH B-24187 · ORDER SO-9931 · MACHINE JET-04` | FR-2 |
| Operator chip | L444 | green dot + "Operator R. Karim · Shift A" | FR-19, D-12 |
| Status items | L619–623 | SCALE 3 kg · READY, SCALE 32 kg · READY, SCANNER, PRINTER, ORGATEX · LINKED 07:41 (amber) | FR-20 |
| Language tag | L625 | "EN" | NFR-16 |
| Clock | L626, L858–865 | hh:mm:ss ticking | FR-20 (strip) |

### 2.2 V1 · Select batch

| Component | Location | Content / behaviour | Req |
|---|---|---|---|
| Scan prompt | L450–456 | animated scan beam (L335–337, reduced-motion aware L338); "Scan a batch card to begin"; "Or touch a row below. Queue received from OrgaTEX at 06:12." | FR-1.3, FR-2 |
| Queue table | L458–484 | columns Batch · Order · Machine · Fabric / lot · Shade · Comp. · Status; selected row highlighted (`tr.sel`, L347) | FR-1 |
| Status tag | L352, L466, L471… | `WEIGHING` (amber `.tag.now`) / `QUEUED` | FR-1.2, D-04 |

### 2.3 V2 · Weigh

| Component | Location | Content / behaviour | Req |
|---|---|---|---|
| Rail header | L494–498 | "Recipe · Teal 4C", "B-24187", "{n} of 5 components weighed" | FR-3.2 |
| Component row | L696–716, CSS L209–225 | swatch colour, name, `code · scale`, target + unit, state label (✓ actual / WEIGHING / PENDING); active = amber left border; done = dimmed | FR-4.1, FR-15 |
| Component header | L504–507, L740–743 | name; meta `code · LOT · CONTAINER · TARE` | FR-4.2, FR-5, FR-6, FR-7 |
| Scale badge | L508–512 | "Scale selected" / scale name / "automatic" | FR-8 |
| Readout: Weighed now | L516–519 | large (52 px, L250), zone-coloured (L252–255) | FR-9, NFR-9 |
| Readout: Still to weigh | L520–523 | 30 px | FR-11 |
| Readout: Target | L524–527 | 30 px | FR-10 |
| Progress bar | L531–535 | fill (zone colour), tolerance band (green), target line; `role="progressbar"` with aria values | FR-11 |
| Bar caption | L536–540 | "0" · "TOLERANCE ±x (lo – hi)" · max | FR-11.4 |
| Status line | L541, L768–776 | zone-coloured message | FR-11, FR-14 |
| Surplus panel | L544–554 | shown only in over zone: heading, recalculation table, "Proposal: recalculate…" | FR-14 (detection), WB-24 (rule) |
| Key: OK · Confirm F1 | L557 | green; disabled unless ok zone | FR-13 |
| Key: Re-tare F2 | L558 | | FR-7 |
| Key: Quit F4 | L559 | ghost style | FR-15 |
| Key: Supervisor override | L560 | ghost, right-aligned | FR-21 |

### 2.4 V3 · Confirm & print

| Component | Location | Content / behaviour | Req |
|---|---|---|---|
| Heading | L570 | "Batch B-24187 weighed" (green) | FR-16 |
| Summary list | L571–578 | Components weighed 5 of 5 · All within tolerance YES · Total dispensed 35.322 kg · Elapsed 6 min 41 s · Operator · Written to OrgaTEX CONFIRMED 07:48:22 | FR-16, FR-17 |
| Write-back note | L579–582 | "Actual consumption posted against the batch. Container released for transport to JET-04." | FR-17 |
| Key: Print ticket F1 | L584 | | FR-18 |
| Key: Next batch F3 | L585 | | FR-16.5 |
| Ticket preview | L590–610 | paper-styled: header, Batch/Order/Machine/Shade/Date/Oper., component TGT/ACT lines, "ALL WITHIN TOLERANCE", barcode, batch ID | FR-18 |
| Label disclaimer | L611–613 | "Label content is invented." | A-04 |

### 2.5 Visual tokens (to preserve)

| Token group | Location | Notes |
|---|---|---|
| HMI palette — always dark | L18–30 | `--ok #2fbf6b`, `--warn #f0a726`, `--over #e8503a`, `--steel #5b8cc4` |
| Typography | L32–33 | mono for numbers/codes, sans for labels; tabular numerals |
| Key sizing | L298–305 | min-height 62 px, min-width 150 px → NFR-8 |
| Responsive | L194, L243, L356 | stage/readout/done collapse to one column on narrow widths |
| Motion | L263, L338 | bar transition; reduced-motion respected |

---

## 3. User Actions

| Action | Control | Prototype behaviour | Approved product behaviour | Req |
|---|---|---|---|---|
| Scan batch card | scanner | **Not implemented** (visual only, L450–456) | Selects batch | FR-2 |
| Touch queue row | row | **No handler** — rows are static | Selects batch | FR-2 |
| Touch component row | rail row | `select(i)` — any non-done component becomes active, weight reset (L718–724) | Only the next in sequence; others no effect | FR-15, **D-03** |
| Dispense | (physical) | simulated by S0 buttons (L787–809) | Real/dummy scale weight | FR-9, DB-4 |
| OK · Confirm | F1 | records `actual = now`, marks done, activates first pending, or shows V3 if none (L814–822) | + server-side validation, immutable record | FR-13 |
| Re-tare | F2 | `reset()` — weight to 0 only (L811) | Tare command to scale + reset + log | FR-7, **D-06** |
| Quit | F4 | `reset()` — weight to 0 only (L812) | Abandon component, log, return to queue | FR-15, **D-07** |
| Supervisor override | button | status text "OVERRIDE REQUESTED — AWAITING SUPERVISOR" (L824–826) | PIN + reason → OVERRIDDEN record | FR-21, **D-08** |
| Print ticket | F1 (V3) | **No handler** | `POST /api/tickets` + preview | FR-18 |
| Next batch | F3 (V3) | **No handler** | Return to queue | FR-16 |
| Switch screen | S0 segmented control | free navigation (L829–839) | **Not a product action** — navigation is flow-driven | — |
| Simulate dispense / overshoot / reset | S0 | L802–810 | Training simulation panel | DB-4, DB-7 |
| Toggle question pins | S0 | L842–845 | Not product | — |

---

## 4. Application States

### 4.1 Screen (view) state

`QUEUE` → `WEIGH` → `DONE` (L829–836). Prototype opens on `WEIGH` (L490 `active`) in a **mid-batch snapshot**: Blue and Red done, Yellow active (L678–682, `activeIdx = 2` L685).

### 4.2 Component state

`pending` · `active` · `done` (L678–682, CSS L216–225).

### 4.3 Weighing zone (live weight vs target)

From `zone(v)` (L729–735):

| Zone | Condition (prototype) | Visual | Confirm |
|---|---|---|---|
| `under` | v < 0.9 × target | neutral readout, steel fill | disabled |
| `near` | 0.9 × target ≤ v < target − tol | amber | disabled |
| `ok` | target − tol ≤ v ≤ target + tol | green | **enabled** |
| `over` | v > target + tol | red; surplus panel shown | disabled |

### 4.4 Other states shown

| State | Location |
|---|---|
| Override requested | L825 |
| Device READY (green) / warning (amber, OrgaTEX) | L619–623, L323–324 |
| Batch WEIGHING / QUEUED | L466, L471 |
| Write-back CONFIRMED | L577 |

### 4.5 States **required but absent** from the prototype

Scale OFFLINE · scanner/printer/OrgaTEX unavailable · write-back PENDING / retry · identity ✓ verified / mismatch · override PIN entry · batch RELEASED / WEIGHED / not-released rejection · printing / printed / print failed · operator selection at session start · resume of an in-progress batch. → FR-2, FR-4, FR-17, FR-18, FR-19, FR-20, FR-21.

---

## 5. Data Displayed

| Data | Where | Example |
|---|---|---|
| Station | L441 | STATION 01 |
| Batch, order, machine | L442, L464 | B-24187, SO-9931, JET-04 |
| Fabric / lot, weight | L465 | 100% CTN knit · 480 kg |
| Shade | L465, L495 | Teal 4C |
| Component count | L465 | 5 |
| Batch status | L466 | WEIGHING |
| Queue received time | L454 | 06:12 |
| Component name, code, colour | L678–682 | Remazol Yellow RGB, DYE-4471, #d9a520 |
| Target, unit, tolerance | L678–682 | 94.0 g, ±0.5 g |
| Scale | L678–682 | 3 kg precision |
| Lot, container, tare | L678–682 | 2026-0387, C-12, 214 g |
| Live weight, remaining | L516–523 | 0.0 g, 94.0 g |
| Tolerance range | L538 | 93.5 – 94.5 |
| Actuals | L678–679, L601–605 | 1241.5 g … |
| Totals, elapsed | L574–575 | 35.322 kg, 6 min 41 s |
| Operator, shift | L444 | R. Karim · Shift A |
| Write-back time | L577 | 07:48:22 |
| Ticket date | L597 | 2026-08-04 07:48 |
| Device / link status | L619–623 | READY / LINKED 07:41 |

---

## 6. Data Required (to build the product)

| Entity | Fields | Source system | Req |
|---|---|---|---|
| Station | id, name, scanner, printer, language, scale threshold | WeighingMS config | FR-8, NFR-15 |
| Batch | id, orderRef, machineRef, fabricDesc, fabricWeightKg, shadeCode, componentCount, status, releasedAt | Dummy OrgaTEX | FR-1, FR-2 |
| Recipe component | sequence, dyestuff (id, code, name, colourHex), targetMg, uom, toleranceMg, lotId | Dummy OrgaTEX | FR-3, FR-12 |
| Dyestuff lot | lotId, dyestuffId | Dummy OrgaTEX | FR-5 |
| Container | id, type, tareMg | WeighingMS | FR-6, FR-7 |
| Scale | id, class, capacityMg, resolutionMg, online, stable, weightMg | Dummy Scale | FR-8, FR-9 |
| Operator / supervisor | id, name, shift, role, (supervisor) PIN hash | WeighingMS | FR-19, FR-21 |
| Weighing session | id, batchId, operatorId, startedAt, completedAt, status | WeighingMS | FR-15, FR-16 |
| Weighing record | component, target/tolerance snapshot, actualMg, lot, container, tare, scale, operator, confirmedAt, result, override | WeighingMS | FR-13, FR-19, FR-21 |
| Consumption posting | batchId, lines, idempotencyKey, postedAt | Dummy OrgaTEX | FR-17 |
| Ticket | id, batchId, content, printedAt | Dummy Printer | FR-18 |
| Audit event | type, actor, detail, occurredAt | WeighingMS | FR-19 |

**Prototype-only data not carried as business data:** per-component `max` (bar scale, L678–682 — replaced by D-05), `scale` label per component (replaced by rule D-01), internal `id` (L678, G-08).

---

## 7. State Transitions

```mermaid
stateDiagram-v2
    [*] --> Queue
    Queue --> Weigh: select RELEASED / WEIGHING batch (touch or scan)
    Queue --> Queue: QUEUED batch → rejected
    Weigh --> Queue: Quit (abandon in-progress component)
    Weigh --> Done: last component confirmed
    Done --> Queue: Next batch

    state Weigh {
        [*] --> Tared: component activated → tare
        Tared --> Under: weight > 0
        Under --> Near: ≥ 90% target
        Near --> OK: ≥ target − tol
        OK --> Over: > target + tol
        Over --> OK: material removed
        OK --> Near: material removed
        Under --> Tared: Re-tare
        Near --> Tared: Re-tare
        Over --> Tared: Re-tare
        OK --> Confirmed: OK · Confirm (F1)
        Over --> OverridePending: Supervisor override
        Under --> OverridePending: Supervisor override
        OverridePending --> Confirmed: PIN + reason
        OverridePending --> Over: cancelled / refused
        Confirmed --> [*]: next pending component activates
    }
```

| Prototype transition | Location | Product (approved) |
|---|---|---|
| any view ↔ any view via S0 | L829–839 | flow-driven only |
| select(i): pending → active, previous active → pending | L718–724 | strict sequence (D-03) |
| OK: active → done; first pending → active; none → V3 | L814–822 | same + server validation |
| Re-tare / Quit / Reset → weight 0 | L810–812 | D-06 / D-07 |
| Override → message | L824–826 | D-08 |

---

## 8. Validation Behaviour

| Rule | Prototype | Location | Product |
|---|---|---|---|
| Confirm only in `ok` zone | `btn-ok.disabled = (z !== "ok")` | L779 | FR-13 + server re-check (422) |
| Tolerance band inclusive both ends | `v >= target − tol` and not `v > target + tol` | L731–732 | FR-12 (D-02) |
| Done component cannot be re-selected | `if state === "done" return` | L719 | FR-15 |
| Remaining never negative | `Math.max(0, target − now)` | L747 | FR-11.2 |
| Bar fill capped | `Math.min(100, …)` | L751 | FR-11.3 |
| No validation of batch status, identity, scale online, operator | — | — | FR-2.3, FR-4, FR-20, FR-19 |

---

## 9. Integration Points

| Integration | Prototype touch-point | Location | Dummy (training) | Req |
|---|---|---|---|---|
| OrgaTEX — batch queue | "Queue received from OrgaTEX at 06:12" + table | L454, L458–484 | `GET /api/batches` | FR-1 |
| OrgaTEX — batch + recipe | crumb, rail, component data | L442, L494–499, L677–683 | `GET /api/batches/:id`, `/recipe` | FR-2, FR-3 |
| OrgaTEX — lots, tolerances | meta line, caption | L506, L538 | in recipe payload | FR-5, FR-12 |
| OrgaTEX — write-back | "Written to OrgaTEX CONFIRMED" | L577–582 | `POST /api/batches/:id/consumption` | FR-17 |
| OrgaTEX — link status | "ORGATEX · LINKED 07:41" | L623 | status / fault injection | FR-20 |
| Scales — live weight | "Weighed now" | L516–519 | `GET /api/scales/:id/weight` | FR-9 |
| Scales — selection | scale badge | L508–512 | `GET /api/scales` + D-01 rule | FR-8 |
| Scales — tare | Re-tare key, TARE meta | L558, L506 | `POST /api/scales/:id/tare` | FR-7 |
| Scales — status | strip items | L619–620 | `GET /api/scales/:id/status` | FR-20 |
| Scanner — batch / dyestuff scan | scan prompt | L450–456 | keyboard-wedge emulation (DB-3) | FR-2, FR-4 |
| Scanner — status | strip | L621 | DB-3 | FR-20 |
| Printer — ticket | ticket preview, Print key | L584, L590–610 | `POST /api/tickets` | FR-18 |
| Printer — status | strip | L622 | DB-5 | FR-20 |

---

## 10. Business Rules Embedded in the JavaScript

| # | Rule | Location | Disposition |
|---|---|---|---|
| R-1 | Zone classification (under / near / ok / over) | L729–735 | **Adopted** — FR-9, FR-12, D-05 |
| R-2 | Confirm enabled iff zone = ok | L779 | **Adopted** — FR-13 (+ override FR-21) |
| R-3 | Remaining = max(0, target − now) | L747 | **Adopted** — FR-11 |
| R-4 | Bar % = now ÷ component `max`; band lo/hi = (target ∓ tol) ÷ max; min band width 0.6% | L751–761 | **Adapted** — max = target × 4/3 (D-05) |
| R-5 | Display precision: kg → 3 dp, g → 1 dp | L692–693 | **Adopted** |
| R-6 | Surplus shown in status = now − **target** | L771 | **Question** — BRD glossary defines surplus as above tolerance **max** (U-08) |
| R-7 | Surplus panel recalculates remaining components by the same % (24.000 → 24.624 kg, 9.600 → 9.850 kg; +2.6%) — **hard-coded** text | L545–549 | **Not adopted** — decided in WB-24 (A-08, U-01) |
| R-8 | After confirm, next = first `pending` (any order) | L818 | **Adapted** — strict sequence (D-03) |
| R-9 | Any non-done component can be activated | L718–720 | **Not adopted** (D-03) |
| R-10 | Re-tare = Quit = Reset = weight → 0 | L810–812 | **Replaced** — D-06, D-07 |
| R-11 | Simulated pour: every 34 ms, step = max(0.4% target, 5.5% remaining), easing to landing | L787–800 | **Training-only** — DB-4 dispense profile |
| R-12 | Simulate dispense lands at target + 0.4 × tol; overshoot at target + 4.8 × tol | L802–809 | **Training-only** — DB-4 (overshoot gives +2.4 g on Yellow) |
| R-13 | Reduced motion → jump straight to landing value | L691, L791 | **Adopted** (a11y) |
| R-14 | Barcode = pseudo-random bars (seed 7), not an encoding | L848–856 | **Replaced** — real Code 128 of batch ID (FR-18.3, T-06) |
| R-15 | Clock starts at fake 07:47:03 | L858–865 | **Replaced** — real time |
| R-16 | V3 summary, write-back time, ticket lines are static HTML | L571–605 | **Replaced** — computed from records (FR-16, FR-18.4) |

---

## 11. Assumptions Represented by the Prototype

| # | Assumption | Location | Captured as |
|---|---|---|---|
| P-1 | Weight can be read continuously | L517 pin 16, L645 | A-05 |
| P-2 | Surplus compensation = recalculate remaining components | L551–552 pin 25, L646 | A-08 (not adopted) |
| P-3 | One operator weighs one component at a time | L647 | Scope (single session) |
| P-4 | Queue is owned by OrgaTEX | L454 pin 10, L647 | A-01, C-01 |
| P-5 | Scale is chosen automatically | L511 pin 15 | A-06, D-01 |
| P-6 | Tolerance is ± absolute per component | L538 pin 24 | A-07, D-02 |
| P-7 | One container per component, with known tare | L506 pin 29 | A-09, D-10 |
| P-8 | Lots are known per component | L506 pin 28 | A-09, D-10 |
| P-9 | Operator identified per shift | L444 pin 37 | A-09, D-12 |
| P-10 | English UI | L625 pin 35 | A-10 |
| P-11 | Ticket content as drawn | L612 pin 18 | A-04 |
| P-12 | Write-back succeeds at completion | L577 pin 11 | A-02 |
| P-13 | 15″ touch terminal with F-keys | L156, L557–559 | NFR-8, NFR-11 |
| P-14 | Overrides need a supervisor | L560 pin 33 | D-08 |

---

## 12. Questions the Prototype Cannot Answer

| # | Question | Why the prototype can't answer | Disposition |
|---|---|---|---|
| UQ-1 | How is a batch actually selected (rows/scan are not wired)? | No handlers (L463–482) | Answered by FR-2 |
| UQ-2 | What is "surplus" — above target or above tolerance max? | R-6 vs BRD glossary | **New U-08** → WB-24 |
| UQ-3 | What happens after an overshoot is accepted / compensated / rejected? | Panel is static (L544–554) | U-01 → WB-24 |
| UQ-4 | What does the ticket show if a component was overridden? | Only "ALL WITHIN TOLERANCE" drawn (L607) | FR-18 (override notice) |
| UQ-5 | What happens on scale / scanner / printer / OrgaTEX failure? | All statuses static READY (L619–623) | FR-20, D-13 |
| UQ-6 | How does the operator log in / change? | Static chip (L444) | D-12, Q37 |
| UQ-7 | How is "Elapsed" measured? | Static 6 min 41 s (L575) | U-05 |
| UQ-8 | What happens with negative weight (container lifted off) or weight beyond scale capacity? | Simulation never produces it | **New U-09** (interim: show value, treat as under / over-capacity → confirm disabled) |
| UQ-9 | Must the reading be stable before confirmation? | No stability concept | U-07, T-05 |
| UQ-10 | Where does "Queue received at 06:12" come from, and how often is it refreshed? | Static (L454) | FR-1.3 (last successful fetch) |
| UQ-11 | What is printed / how is the ticket physically produced? | "Label content is invented" (L612) | A-04, Q18 |
| UQ-12 | What does "Container released for transport" trigger? | Text only (L580) | Out of scope (no transport, §5.2) |

---

## 13. Deliberate Deviations from the Prototype (for WB-28 validation)

| # | Prototype | Product | Reason |
|---|---|---|---|
| DV-1 | Any pending component selectable | Strict sequence | D-03, WB-23 |
| DV-2 | Bar max per component (1600 / 520 / 125 g, 32 / 14 kg) | target × 4/3 (1653.3 / 514.7 / 125.3 g, 32.000 / 12.800 kg) — Yellow and Sodium Sulphate identical; Blue, Red, Soda Ash differ slightly | D-05 |
| DV-3 | Re-tare / Quit only reset weight | Tare command / abandon + return to queue | D-06, D-07 |
| DV-4 | Override shows a message | PIN + reason dialog | D-08 |
| DV-5 | No identity verification | Scan-to-verify (Should) | D-09 |
| DV-6 | No failure states | Offline / pending / retry states | D-13 |
| DV-7 | Free screen navigation + demo controls in the HMI area | Flow-driven navigation; separate training panel | DB-7 |
| DV-8 | Opens mid-batch on Weigh | Opens on Select batch; fresh session | FR-1, FR-2 |
| DV-9 | Static V3 summary / ticket | Computed from records | FR-16, FR-18 |
| DV-10 | Question pins | Not shown | Not a product feature |
