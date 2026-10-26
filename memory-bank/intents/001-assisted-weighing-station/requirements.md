---
intent: 001-assisted-weighing-station
phase: inception
status: draft
created: 2026-10-26T14:26:38Z
updated: 2026-10-26T14:26:38Z
---

# Requirements: Assisted Dyestuff Weighing Station (WeighingMS)

> **Stage: INTENT — APPROVED at Checkpoint 1 (2026-10-26T14:30:03Z), including the proposed deferrals.**
> This file currently captures the Intent only: problem, users, outcome, scope, sources, integrations and unknowns.
> Detailed Functional / Non-Functional Requirements are elaborated in Workbook Step 7 after the Intent is approved.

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

### Intent type

New Feature — green-field.

### Source artifacts

| Source | Role in this intent |
|---|---|
| `docs/brief.md` | BRD v1.1 **draft**. Business problem, objectives, requirements, data model, assumptions A-01…A-15. *Nothing in it is confirmed by FCI.* |
| `docs/customize-weighing-station.html` | **UI/UX reference.** Functional prototype with three views — *1 · Select batch*, *2 · Weigh*, *3 · Confirm & print*. The product must reproduce its functional experience; it is not to be redesigned. Self-described as "not a specification": its values, layout and terminology are assumptions. |
| `Workbook.md` | Training procedure: defines the Dummy API training contract (Step 16), seed scenario (Step 17) and demonstration criteria. |
| `memory-bank/standards/*` | Approved tech-stack, data-stack, coding-standards and api-conventions. |

## Users

| User | Role | Interest |
|---|---|---|
| **Weighing operator** — *primary user* | Selects batch, weighs each component, confirms, prints ticket | Faster and less stressful than paper; usable with gloves (BR-20, NFR-07) |
| Dyehouse supervisor | Authorises tolerance overrides; monitors progress | Override authority, visibility (BR-13, BR-22) |
| Lab / QA | Investigates shade failures | Weighed-vs-recipe record per component (BR-14) |
| Store / inventory | Reconciles stock | Actual consumption per lot (BO-04) |
| Trainer / workshop participant | Runs the demo and tests | A complete, repeatable, demonstrable flow |

## Business Goals

| Goal | Success Metric (training implementation) | Priority |
|---|---|---|
| BO-01 Stop out-of-tolerance weighings reaching production | Confirmation is impossible outside tolerance without supervisor override — proven by automated boundary tests | Must |
| BO-02 Component-level traceability | 100% of confirmed weighings store target, actual, operator, scale, lot, container, tare, timestamp | Must |
| BO-04 Reconcile actual vs theoretical consumption | Completed batch posts actual consumption to (Dummy) OrgaTEX and it is retrievable there | Must |
| BO-05 Faster shade-failure investigation | A past batch's weighings can be reconstructed from stored records | Should |
| BO-06 Preserve operator throughput (guard) | Full B-24187 batch can be weighed through the UI without dead ends; real baseline unknown (A-14) | Should |
| BO-03 Reduce weighing-attributable rework | Not measurable in training | Won't (this intent) |

## Desired Outcome

A running application, started locally, in which an operator can:

1. see the batch queue obtained from the Dummy OrgaTEX API and select **B-24187** (SO-9931 · JET-04 · Teal 4C);
2. load its five-component recipe — Remazol Brill. Blue RSPL, Remazol Red RB, Remazol Yellow RGB, Sodium Sulphate, Soda Ash;
3. weigh each component with lot, container and tare shown, the scale auto-selected (3 kg precision ↔ 32 kg floor), live weight from the Dummy Scale API, target / still-to-weigh / progress / tolerance band / status;
4. confirm only when inside tolerance (e.g. Yellow RGB 94.0 g ±0.5 g → 93.5–94.5 g);
5. handle re-tare, quit, overshoot and supervisor override per approved rules;
6. complete the batch, post consumption to the Dummy OrgaTEX, and generate a ticket via the Dummy Printer;

…with the whole flow covered by automated tests (unit, API, Playwright E2E) and failure scenarios demonstrated.

## Scope

### In scope (this intent)

Aligned to the Workbook Step 7 coverage list:

- Batch queue retrieval and display (from Dummy OrgaTEX)
- Batch selection by touch and by (dummy) barcode scan; batch context display
- Recipe and component list loading
- Component identification (name, code, colour swatch) and recipe-sequence progression (completed / active / pending)
- Dyestuff lot display and capture
- Container and tare handling; re-tare
- Automatic scale selection per component
- Live weight from the selected (dummy) scale
- Target, weighed-now, still-to-weigh, progress bar with tolerance band and target line, status line
- Tolerance evaluation and confirmation gating
- Overshoot detection and the **training rule approved in Workbook Step 24**
- Supervisor override with recorded reason (training-grade authentication)
- Quit / abandon a component
- Batch completion only when all components are confirmed
- Consumption write-back to Dummy OrgaTEX (idempotent)
- Weighing ticket generation and print / print preview via Dummy Printer
- Operator identification and traceability record per weighing
- Device and integration status strip; defined behaviour for scale / scanner / printer / OrgaTEX failure
- **Dummy APIs** for OrgaTEX, Scale, Scanner and Printer, plus training-only simulation controls
- Automated tests and evidence per Workbook

### Out of scope (BRD §5.2 — unchanged)

- Connection to or control of dispensing machines / automated dye kitchens
- Automated container transport
- Dissolving stations, liquid dosing, bulk salt/soda systems
- Recipe authoring or modification (recipes owned by OrgaTEX)
- Replacing or modifying OrgaTEX
- Lab colour matching / shade approval
- Procurement and supplier management; machine-side dyeing control

### Deferrals — **approved at Checkpoint 1**

These are *in scope* in the BRD but are not represented in the prototype or the Workbook's required coverage. **Deferred** for this intent:

| BRD item | Proposal | Reason |
|---|---|---|
| Offline operation + deferred sync (BR-16–18, FR-30–33) | Defer; OrgaTEX outage → defined, safe failure behaviour only | Not in prototype/Workbook; A-03 unresolved |
| Surplus *compensation* recalculation (FR-21–22) | Decide in Step 24; do not assume | A-08 is the BRD's highest-risk assumption |
| Weighing history search & period reporting (FR-29, BR-23) | Defer (records stored, no reporting UI) | Not in prototype |
| Supervisor remote progress view (BR-22) | Defer | Not in prototype |
| Scale calibration enforcement (FR-12, BR-24) | Defer (calibration fields may be seeded, not enforced) | Not in prototype |
| Multi-language UI (FR-37) | English only; text kept externalisable | A-10 assumes English |
| Ticket reprint (FR-28) | Could | Not in prototype |
| 21-key terminal input (IR-17) | F-key hints shown (F1/F2/F4); keyboard shortcuts Could | Prototype shows F-keys |

## Integrations (training substitutes)

| Real conceptual system | Training substitute | Contract basis |
|---|---|---|
| OrgaTEX MES (SETEX) | **Dummy OrgaTEX API** | Workbook Step 16 training contract (`/api/batches…`, `POST …/consumption`) |
| Weighing scales (3 kg precision, 32 kg floor) | **Dummy Scale API** | Workbook Step 16 (`/api/scales…`, tare, weight) |
| Barcode scanner | **Dummy Scanner** | Defined during Requirements/Construction |
| Ticket printer | **Dummy Printer API** | Workbook Step 16 (`POST /api/tickets`) |

- These are **training contracts, not claims about the real interfaces.** No real OrgaTEX, scale, scanner or printer contract is invented (BRD A-01, A-04, A-05, A-10 remain unresolved).
- Each dummy sits behind an adapter interface so that a real integration would replace only the adapter (BRD IR-07).
- The UI must obtain all scenario data through these APIs — nothing hard-coded in UI components (Workbook Rule 5).

---

## Functional Requirements

*To be elaborated in Workbook Step 7 (Requirements) after Intent approval.*

## Non-Functional Requirements

*To be elaborated in Workbook Step 7.* Candidate NFRs carried from the BRD: NFR-01 (≤200 ms display lag), NFR-02 (recipe in ≤3 s), NFR-05 (confirmed weighing durable), NFR-07 (gloved-hand targets), NFR-08 (readout legible at 1.5 m), NFR-11 (externalised text), NFR-16 (fixed-point arithmetic).

---

## Constraints

### Technical Constraints

**Project-wide standards**: loaded from `memory-bank/standards/` (tech-stack, data-stack, coding-standards, api-conventions).

**Intent-specific constraints**:

- Reproduce the supplied prototype's functional experience; do not redesign it.
- Do not copy the prototype's JavaScript implementation (Workbook Step 20); build from approved requirements.
- All external systems accessed only via Dummy APIs behind adapters.

### Business Constraints

- C-01 / C-02: OrgaTEX remains the source of truth; WeighingMS never modifies it beyond posting consumption / weighing status.
- C-03: no connection to dispensing machinery.
- C-05: operators may have limited computer literacy.
- The BRD is an unagreed draft; every dependent requirement must cite its assumption.

---

## Assumptions

### From the BRD (all unconfirmed by FCI)

| ID | Assumption | Risk if Invalid | Mitigation in this intent |
|---|---|---|---|
| A-01 | OrgaTEX exposes a REST API for batches, recipes, tolerances, dyestuffs | **Severe** — premise fails | Dummy OrgaTEX behind adapter |
| A-02 | OrgaTEX accepts consumption write-back | **Severe** — BO-04 unachievable | Dummy write-back behind adapter |
| A-03 | Weighing continues offline and syncs later | Moderate | Deferred (see above) |
| A-04 | Ticket printer present; content defined by FCI | Low | Dummy printer; ticket content from prototype |
| A-05 | Scales stream ≥10 Hz with stability flag | **Severe** — guided weighing redesign | Dummy scale streams simulated weight |
| A-06 | Rule-based scale selection by target quantity; calibration known | Moderate | Threshold to be decided in Step 7 |
| A-07 | Per-component tolerance, % with absolute floor, from OrgaTEX | Moderate | Tolerance delivered per component by Dummy OrgaTEX |
| A-08 | Surplus compensation = proportional recalculation | **High** | Decided explicitly in Step 24 |
| A-09 | Per-operator traceability; lots captured at weighing | Moderate | Traceability record per weighing |
| A-10 | Barcoded dyestuffs; English UI; 21-key terminal mirrors touch | Moderate | Dummy scanner; English |
| A-11 | One station, one site | Low | Single station STN-01 |
| A-12 | Powders only | Moderate | Powders only |
| A-13 | Today's process is paper-based and unrecorded | **High** (business case) | Not testable in training |
| A-14 | Baselines/targets set later | Low | Not measured |
| A-15 | Volume fits one station | Moderate | Not measured |

### Training-implementation assumptions (new — for validation)

| ID | Assumption | Risk if Invalid | Mitigation |
|---|---|---|---|
| T-01 | Seed data (batches, components, targets, tolerances, lots, containers, tares) is taken from the prototype | Scenario differs from Workbook | Workbook Step 17 cross-check |
| T-02 | The dummy scale's weight is driven by training-only simulation controls (mirroring the prototype's "Simulate dispense / overshoot") | Demo not repeatable | `/api/_sim/...` per api-conventions |
| T-03 | Supervisor authorisation in training uses a dummy PIN | Not production security | Recorded as training-only |
| T-04 | Operator is chosen from a seeded list (prototype shows "R. Karim · Shift A") | Operator ID method unknown (Q37) | Seeded operators |

---

## Open Questions

### From the BRD / prototype pins (owner: FCI — unresolved, carried)

| Question | Owner | Due Date | Resolution |
|---|---|---|---|
| Q6–Q10: Does an OrgaTEX interface exist; what can be read? | FCI / SETEX | Before PRD | Pending — dummy used |
| Q11–Q13: Can consumption be written back; offline behaviour? | FCI / SETEX | Before PRD | Pending — dummy used |
| Q15: Scale models, protocol, auto-selection threshold, boundary behaviour | FCI | Before PRD | Pending |
| Q16: Continuous weight or stabilised only? | FCI | Before PRD | Pending — dummy streams |
| Q18: Ticket printer and label content | FCI | Before PRD | Pending — prototype ticket used |
| Q24: How tolerances are defined and by whom | FCI | Before PRD | Pending |
| Q25–Q26: Meaning of surplus compensation; non-compensable case | FCI | Before PRD | Pending — Step 24 decision |
| Q28–Q29: Lot capture; container identity and tare | FCI | Before PRD | Pending |
| Q33: Override authority, logging, approval | FCI | Before PRD | Pending |
| Q35: Interface language | FCI | Before PRD | Pending — English |
| Q37: Operator login; per-operator traceability | FCI | Before PRD | Pending |

### Prototype gaps to resolve during Requirements (owner: this team)

| Question | Owner | Due Date | Resolution |
|---|---|---|---|
| G-01: Scale-selection threshold (Blue RSPL 1240 g uses the 3 kg scale) | Team | Step 7 | Pending |
| G-02: Tolerance rule — prototype values ≈0.5 % of target, rounded | Team | Step 7 | Pending |
| G-03: Must components be weighed in fixed recipe order? (prototype allows any pending; Workbook requires sequence) | Team | Step 7 | Pending |
| G-04: Batch status model (prototype WEIGHING/QUEUED vs BRD RELEASED) | Team | Step 7 | Pending |
| G-05: Progress-bar maximum and "near" zone (≥90 % of target) rules | Team | Step 7 | Pending |
| G-06: Exact behaviour of Re-tare, Quit, Supervisor override (prototype placeholders) | Team | Step 7 | Pending |
| G-07: Overshoot training rule (prototype scales auxiliaries by dye surplus %) | Team | Step 24 | Pending |
| G-08: Prototype data inconsistency — Blue RSPL `id DYE-4471-B` vs `code DYE-1180` | Team | Step 7 | Pending |
