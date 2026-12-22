---
unit: 004-weighing-session
bolt: 012-weighing-session
stage: model
status: complete
updated: 2026-12-22T16:27:00Z
---

# Static Model - Weighing Session (bolt 012 slice)

Scope: story 008 (detect overshoot and surplus) and story 009 (supervisor override). Workbook Step 24 is a **human decision stop**: the overshoot resolution rule is chosen by the team, not by the AI. This document therefore:
- states what is **known** and what is **assumed**;
- proposes **three safe training rules** with their impact;
- models what holds **under every option**, and says what each option would add or remove.

The decision is asked for at this checkpoint, so the rest of the model can be fixed. It is recorded at the ADR stage as `STEP-24-overshoot-decision.md`.

It **extends** bolt 007 (session, evaluation) and bolt 010 (commands, WeighingRecord, insert-only by ADR-004).

Sources:
- **Stories:** 004/008, 004/009; unit brief 004.
- **Requirements:** FR-14, FR-21; D-08, D-09, D-12; NFR-7, NFR-12, NFR-13; T-03; A-08; U-01, U-02, U-08.
- **ui-analysis:** R-6, R-7, P-2, UQ-2.
- **Workbook Step 24.**
- **Documents only:** no source code was read in this stage.

## Workbook Step 24: overshoot

### Observed problem

The prototype shows overshoot as a business question:
- the status reads "Surplus +2.4 g (+2.6%) — over tolerance";
- a panel proposes recalculating the remaining components by the same percentage (24.000 → 24.624 kg, 9.600 → 9.850 kg). That text is **hard-coded** (ui-analysis R-7).

The prototype calls itself "not a specification" and exists to test, among others, the assumption that "surplus compensation means recalculating the remainder" (P-2).

### What is known (approved)

| Fact | Source |
|------|--------|
| A weight above the upper limit (target + tolerance) is an overshoot; the band is inclusive, so 94.5 g is OK and 94.6 g is OVER | FR-12, FR-14, D-02 |
| Surplus = weighed − target, and % of target. Yellow RGB at 96.4 g → +2.4 g (+2.6 %) | FR-14 AC1, story 008 AC1 |
| Normal confirmation is blocked while OVER (`422 OUT_OF_TOLERANCE`) | FR-14 AC2, bolt 010 |
| Back into the band → Confirm is enabled again | FR-14 AC3 |
| **No automatic recalculation** of other components' targets (pending WB-24) | FR-14 AC4, story 008 AC5 |
| Recovery actions available now: remove material, Re-tare, Quit, Supervisor override | FR-14 |
| An override is possible only while out of tolerance, and needs a supervisor PIN and a mandatory reason. The record has result OVERRIDDEN, the supervisor and the reason; the PIN is never logged or returned | FR-21, D-08, NFR-12, NFR-13 |
| The PIN is a dummy training PIN, stored hashed | T-03, D-12, story 009 |
| An OVERSHOOT audit event is written once per episode | story 008 AC6 |

### What is assumed or open

| Item | Status |
|------|--------|
| **A-08:** "surplus compensation" = proportional recalculation of the remaining components | **High-risk assumption**, not confirmed by FCI (questions Q25-Q26). The prototype's hard-coded table is its only source. |
| **U-08:** is surplus measured above the **target** (prototype, FR-14 text) or above the **upper limit** (BRD glossary)? | Open, for WB-24 |
| **U-02:** can an **under**-tolerance weight also be overridden, or only an over one? | Open; D-08 says "any out-of-tolerance" |
| What happens when an overdose **cannot** be compensated (Q26) | Unknown |
| Whether a dye overdose and an auxiliary overdose (salt, soda) should be treated alike. Auxiliary amounts depend on the liquor ratio, not on the dye amounts. | Unknown: a domain question for FCI |

### Three safe training rules (for your decision)

**Option A: Block and recover, no recalculation (recommended).**
- An over-tolerance component stays unconfirmed. The operator uses one of the defined recovery actions:
  - remove material back into the band, then OK;
  - Re-tare and weigh again;
  - Quit;
  - or a supervisor override, which records the actual weight with result OVERRIDDEN, the supervisor and the reason.
- Other components' targets never change. The surplus is shown and kept on the record (actual vs target), so the dyer and later reports can see it.
- **Impact:**
  - smallest change; exactly what FR-14 and stories 008/009 already say;
  - safe, because no recipe value changes without a human typing it;
  - the shade may be slightly off after an overridden overshoot, which is the supervisor's accountable decision;
  - no FCI answer is needed to build it.

**Option B: Option A, plus a recalculation *proposal* that a supervisor must approve.**
- After an overshoot is overridden, the system computes proportional new targets for the remaining components (the prototype's "+2.6 %") and shows them as a proposal.
- Only with a supervisor's PIN are the remaining targets replaced. That writes new events, and new snapshots on the records.
- **Impact:**
  - builds on the high-risk assumption A-08;
  - changes the session's recipe copy after start (it touches ADR-003), the write-back totals and the ticket;
  - must define rounding, capacity checks (a scaled target may need a different scale) and whether auxiliaries scale at all;
  - roughly doubles this bolt's scope.

  This is not recommended until FCI confirms what compensation means.

**Option C: Strict, overshoot must be physically removed.**
- An OVER component can only be fixed by removing material (or Re-tare / Quit). The supervisor override is allowed **only for under-tolerance** weights.
- **Impact:**
  - the safest for shade quality;
  - but it **contradicts the approved D-08 / FR-21** ("while the weight is outside tolerance"), which would need a change request;
  - it also removes the override from the over state, where the prototype shows it.

**Sub-decisions that ride with the rule:**
- **U-08, surplus base:** proposed **above target** (FR-14 text and prototype), kept in one function so it can change in one place (story 008 technical note).
- **U-02, under-tolerance override:** proposed **yes, both sides** (D-08 "any out-of-tolerance"), but never for a reading out of range (U-09), with the scale offline, with a wrong dyestuff or with no container.

**The rest of this model assumes Option A**, with U-08 = target and U-02 = both sides. "If B" and "If C" notes mark what would change.

## Bounded Context

Unchanged: **Weighing Session**. This bolt adds:
- the **overshoot episode**;
- the **surplus percentage** and the recovery actions in the evaluation;
- the **override request**;
- the **supervisor override** command;
- the **Supervisor**, as reference data.

| Context | Relationship | New in this bolt |
|---------|--------------|------------------|
| Devices (unit 002) | Upstream (`SCALE_GATEWAY`) | Only the reading re-read at override time (T-05), as for confirm |
| Station UI (unit 006) | Downstream | Surplus %, recovery actions, the override request status and the override command; the panel and PIN dialog come in bolt 013 |
| Completion and history (bolt 014) | Downstream, *later* | Read OVERRIDDEN records and the override events (BR-13: "all within tolerance = NO") |

## Domain Entities

| Entity | Properties | Business Rules |
|--------|------------|----------------|
| **Supervisor** (new, reference data) | `supervisorId`, `name`, `pinHash` | Seeded (D-12; one training supervisor). The PIN is stored **only as a hash**; there is no read path that returns it. Training grade: no lockout after wrong PINs (story 009 technical note). |
| **SessionComponent** (extended) | adds `overshoot` (the open episode: `startedAt`, or none) and `overrideRequest` (`requestedAt` and the operator, or none) | An **episode** opens when the live evaluation first finds the component OVER. It closes when the weight is no longer OVER, or on re-tare, quit, confirm or override. At most one OVERSHOOT event per episode (story 008 AC6). An **override request** exists only while the component is ACTIVE and out of tolerance. |
| **WeighingRecord** (extended, insert-only) | `result` now IN_TOLERANCE **or OVERRIDDEN**; adds `supervisorId` and `overrideReason` (both only for OVERRIDDEN) | An OVERRIDDEN record has the same snapshots as a normal one (bolt 010), plus the authoriser and the reason. `actualMg` is the re-read weight; the surplus is derived (actual − target), never stored separately. Never updated or deleted (ADR-004). |
| **AuditEvent** (extended) | new types: **OVERSHOOT**, **OVERRIDE_REQUESTED**, **OVERRIDE_CANCELLED**, **OVERRIDE**, **OVERRIDE_REFUSED** | None ever carries the PIN (NFR-13). |

## Value Objects

| Value Object | Properties | Constraints |
|--------------|------------|-------------|
| **Surplus** (extended) | `surplusMg` (bolt 007), and new `surplusPctTenths` | Integer only (NFR-6). `surplusMg` = weighed − target while OVER, else 0 (U-08 = target, behind one function). `surplusPctTenths` = surplus × 1000 / target, rounded half up: 2 400 mg on 94 000 mg → 26 → "+2.6 %". |
| **RecoveryAction** (new) | REMOVE_MATERIAL, RETARE, QUIT, SUPERVISOR_OVERRIDE | Listed in the evaluation while OVER (story 008 AC4). |
| **OverrideApplicability** (new) | yes/no, with the reason when no | Applicable when the reading is online, in range, and out of tolerance (OVER, or UNDER/NEAR below the band), with the container assigned and identity not blocked. A wrong dyestuff can never be overridden (D-09). *If C:* only below the band. |
| **Evaluation** (extended) | adds `surplusPctTenths`, `recoveryActions`, `overrideAvailable` | `canConfirm` and `blockedBy` are unchanged: an override is a separate command, never a normal confirm. |
| **OverrideReason** | text | Required: non-empty after trimming; length limit in Design. |

### Command rules

**Overshoot episode** (written by the live evaluation, story 008 AC6). When the live view evaluates the active component as OVER and no episode is open, it opens one and writes **OVERSHOOT** with `seq`, `weightMg`, `surplusMg` and `surplusPctTenths`.
- When the component is no longer OVER (removed into the band, or below it), the episode closes **silently**. The next OVER opens a new episode and writes a new event.
- Opening is "at most once" even with several screens polling: a conditional update decides it (Design).
- A read that is otherwise read-only writes **only** this, and only on the transition.

**Override request** (FR-21: "OVERRIDE REQUESTED — AWAITING SUPERVISOR", story 009 AC6).
- **Request:**
  - the common sequence checks (bolt 010);
  - then applicability, on a fresh reading: not applicable → `409 OVERRIDE_NOT_APPLICABLE`;
  - then the request is stored and **OVERRIDE_REQUESTED** written.
  - The session view and the live view report the request, so every screen shows the status.
- **Cancel:** the request is cleared, with **OVERRIDE_CANCELLED**.
- A request also ends with the override itself, a re-tare, a quit or a normal confirm; those don't write a separate cancel event.

**Supervisor override** (story 009; FR-21; D-08). Checks run in order; the first failure is the answer.
1. The common sequence checks (bolt 010).
2. Reason empty → `400 VALIDATION_FAILED` (before any device call).
3. No container → `409 CONTAINER_MISSING`. Identity blocked (MISMATCH, or a required scan missing) → `409 IDENTITY_NOT_VERIFIED`: an override never bypasses identity.
4. The server re-reads the scale (T-05). Unavailable → `503`.
5. Out of range (U-09) → `422 OUT_OF_RANGE`. Within tolerance → `409 OVERRIDE_NOT_APPLICABLE` (story 009 AC1 and its edge case: the weight came back into the band during PIN entry, so a normal confirm is offered).
6. The supervisor's PIN does not match their hash → `403 INVALID_SUPERVISOR_PIN`, an **OVERRIDE_REFUSED** event (supervisor, seq, weight; **no PIN**), and no record. A wrong PIN does not end the request.
7. Otherwise, in **one transaction**:
   - insert the WeighingRecord with `result` OVERRIDDEN, `supervisorId` and `overrideReason`;
   - mark the component CONFIRMED with `actualMg`;
   - make the next component ACTIVE;
   - write **OVERRIDE** (supervisor, reason, recordId, actual, surplus) and **COMPONENT_CONFIRMED** (result OVERRIDDEN).
8. After the commit, the tare on activation runs (bolt 010).

The weight check comes before the PIN check (step 5 before 6), so an override that no longer applies is refused whatever PIN was typed.

## Aggregates

| Aggregate Root | Members | Invariants (new) |
|----------------|---------|------------------|
| **WeighingSession** | as bolt 010, plus each component's overshoot episode and override request | 11. At most one open overshoot episode and one override request per component, and only on the ACTIVE one. 12. A component is CONFIRMED with result OVERRIDDEN only through a valid supervisor PIN and a non-empty reason, while out of tolerance (NFR-12). 13. No command changes another component's target (FR-14 AC4; *if B:* only an approved recalculation). |
| **Supervisor** | - | The PIN hash never leaves the server's domain; comparisons are constant-time (Design). |

## Domain Events

| Event | Trigger | Payload (never a PIN) |
|-------|---------|-----------------------|
| **OvershootDetected** (OVERSHOOT) | First OVER evaluation of an episode | seq, weightMg, surplusMg, surplusPctTenths, operatorId, at |
| **OverrideRequested** (OVERRIDE_REQUESTED) | Operator asks for a supervisor | seq, weightMg, operatorId, at |
| **OverrideCancelled** (OVERRIDE_CANCELLED) | Operator cancels the request | seq, operatorId, at |
| **OverrideRefused** (OVERRIDE_REFUSED) | Wrong PIN | seq, supervisorId, weightMg, operatorId, at |
| **OverrideApproved** (OVERRIDE) | Valid PIN and reason, committed | seq, recordId, supervisorId, reason, actualMg, surplusMg, operatorId, at |
| **ComponentConfirmed** (COMPONENT_CONFIRMED, bolt 010) | The same commit | as bolt 010, with result OVERRIDDEN |

## Domain Services

| Service | Operations | Dependencies |
|---------|------------|--------------|
| **WeightEvaluator** (extended, pure) | `surplusPctTenths`; `recoveryActions`; `overrideApplicability(evaluation, identity, container)` | none |
| **SurplusPolicy** (new, pure) | `surplusMg(weight, band)`: the **one** place where U-08 lives | none |
| **ComponentCommands** (extended, application) | `requestOverride`, `cancelOverride`, `override(sessionId, seq, supervisorId, pin, reason)` | as bolt 010, plus SupervisorRepository and PinHasher |
| **LiveEvaluation** (extended, application) | Opens and closes overshoot episodes; reports the override request | as bolt 010 |
| **PinHasher** (port) | `hash(pin)`, `verify(pin, hash)` | Implementation in Design (no PIN in logs, errors or stack traces) |

## Repository Interfaces

| Repository | Methods |
|------------|---------|
| **SupervisorRepository** (new) | `list()` (id and name only, for the picker), `findWithHash(supervisorId)` (application layer only) |
| **WeighingSessionRepository** (bolt 010) | `save(...)` as before. Episode opening is a conditional write (only if none is open). |
| **WeighingRecordRepository** (bolt 010) | unchanged (read only); records now carry the override fields |

## Ubiquitous Language

| Term | Definition |
|------|------------|
| Overshoot | The live weight is above the upper limit (target + tolerance) |
| Surplus | Weighed − target while over (U-08), in mg and in % of target with one decimal |
| Overshoot episode | One continuous stretch of OVER readings for a component; logged once |
| Recovery action | What the operator can do about an overshoot: remove material, Re-tare, Quit, Supervisor override |
| Override request | The operator asking for a supervisor; the station shows "OVERRIDE REQUESTED — AWAITING SUPERVISOR" |
| Supervisor override | A supervisor's PIN and reason that confirm an out-of-tolerance weight as OVERRIDDEN |
| OVERRIDDEN | The record result for an override; everything else about the record is as for IN_TOLERANCE |

## Decisions for this model (for review at this checkpoint)

1. **Workbook Step 24 rule: decided by the human on 2026-12-22: Option A** (block and recover, no recalculation), **U-08 = above target**, **U-02 = both sides**. The ADR stage records it as `STEP-24-overshoot-decision.md`. The "If B" and "If C" notes above no longer apply.
2. **The overshoot episode is detected by the live evaluation**, the only place that sees every reading. Its OVERSHOOT event is written once per episode through a conditional write. A GET that writes is unusual, so this is limited to the transition and is idempotent.
3. **The override request is server-side state** (request and cancel commands, two audit types). Story 009 AC6 says the *session view* shows "OVERRIDE REQUESTED — AWAITING SUPERVISOR", so it can't live only in the browser.
4. **The supervisor is chosen, then types a PIN** (supervisorId + PIN). The PIN is not an identifier: two supervisors could share one, and looking up by PIN would mean testing every hash. The seed has one supervisor, preselected in the UI.
5. **Order of checks:** sequence → reason → container/identity → re-read scale → applicability → PIN. A wrong dyestuff can never be overridden, and an override that no longer applies is refused before the PIN is tested.
6. **An override writes OVERRIDE and COMPONENT_CONFIRMED.** OVERRIDE carries the authorisation; COMPONENT_CONFIRMED keeps progression and history uniform (bolt 014 counts confirmations).
7. **The surplus is not stored on the record.** It is derivable as actual − target and is put in the OVERRIDE and OVERSHOOT events. The record keeps only `supervisorId` and `overrideReason` beyond bolt 010.
8. **`surplusPctTenths` is an integer** (tenths of a percent, half up), so no fraction is formed (NFR-6). The UI shows "+2.6 %".
9. **A wrong PIN does not cancel the request and has no lockout** (training grade, story 009 technical note). Each wrong PIN is logged as OVERRIDE_REFUSED without the PIN.
