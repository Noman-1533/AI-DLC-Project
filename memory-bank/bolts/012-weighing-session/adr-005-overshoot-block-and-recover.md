---
bolt: 012-weighing-session
created: 2026-12-22T16:33:14Z
status: accepted
superseded_by:
---

# ADR-005: Overshoot is blocked and recovered by the operator; no recipe recalculation (Workbook Step 24)

## Context

The supplied prototype shows overshoot as a business question:
- a status line, "Surplus +2.4 g (+2.6 %) — over tolerance";
- a panel that proposes recalculating the remaining components by the same percentage (24.000 → 24.624 kg, 9.600 → 9.850 kg). That table is hard-coded (ui-analysis R-7). The prototype calls itself "not a specification", and P-2 lists "surplus compensation means recalculating the remainder" as an assumption to test.

Workbook Step 24 asks the team, not the AI, to choose the training rule. Three things were open:
- **A-08**, a high-risk assumption: that compensation means proportional recalculation. FCI questions Q25-Q26 are unanswered.
- **U-08:** is surplus measured above the target or above the upper limit?
- **U-02:** can an under-tolerance weight also be overridden?

Three safe training rules were proposed in `ddd-01-domain-model.md`:
- **A:** block and recover;
- **B:** A plus a supervisor-approved recalculation;
- **C:** strict removal only.

The human chose on 2026-12-22.

## Decision

For this training implementation:

1. **An over-tolerance component stays unconfirmed.** Normal confirmation is refused (`422 OUT_OF_TOLERANCE`).
2. The operator uses one of the **defined recovery actions**:
   - **remove material** until the weight is back in the band, then confirm normally;
   - **Re-tare** and weigh again;
   - **Quit** the component (resumable later);
   - **Supervisor override:** a supervisor's PIN and a mandatory reason confirm the **actual** weight with result `OVERRIDDEN`, the supervisor and the reason.
3. **No automatic recipe recalculation** is performed. No command changes another component's target. A future rule would need a new ADR, based on an approved business rule from FCI.
4. **Surplus is measured above the target** (U-08): surplus = weighed − target, and % of target with one decimal, rounded half up. Yellow RGB at 96.4 g → +2.4 g (+2.6 %). The rule lives in one function, so a later change is local.
5. **A supervisor may override both sides of the band** (U-02, as D-08 says). This never applies to a reading out of range, an offline scale, a wrong dyestuff or a missing container.
6. Each overshoot **episode** is logged once (OVERSHOOT). Every override attempt is logged (OVERRIDE / OVERRIDE_REFUSED), never with the PIN.

## Rationale

Option A is exactly what the approved requirements already say (FR-14 AC1-4, FR-21, D-08, stories 008 and 009). It needs no unconfirmed assumption, and it never changes a recipe value without a human typing it.

An overridden overshoot leaves the bath slightly off the recipe. That is a visible, accountable, recorded decision by a supervisor, which is safer than an automatic recalculation built on A-08. A-08 may also be wrong for auxiliaries, whose amounts follow the liquor ratio rather than the dye amounts.

### Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|--------------|
| **B:** A plus a supervisor-approved proportional recalculation of the remaining targets | Matches the prototype's idea; could keep the shade ratio | Built on A-08 (high risk, unconfirmed); changes the session's recipe copy (ADR-003), write-back totals and the ticket; needs rules for rounding, scale capacity and auxiliaries; roughly doubles the bolt | No approved business rule to implement |
| **C:** overshoot must be physically removed; override only for under-tolerance weights | Safest for shade quality | Contradicts approved D-08 and FR-21 ("while the weight is outside tolerance"); removes the override where the prototype shows it | Would need a change request |
| **A:** block and recover (chosen) | Matches the approved requirements; no recipe change; fully audited | An overridden overshoot is accepted as weighed | - |

## Consequences

### Positive

- No hidden recipe changes: the target of every component is the session's snapshot from start (ADR-003), always.
- Every exception is attributable: the supervisor, the reason, the actual weight and the surplus are in the audit trail.
- The surplus base can change in one place if the team later decides "above the upper limit".

### Negative

- A batch with an overridden overshoot can be off-shade. Correcting it is outside WeighingMS.
- The prototype's recalculation panel is **not** reproduced. The overshoot panel (bolt 013) shows the surplus and the recovery actions only.

### Risks

- **The business may later want compensation:** a new ADR and bolt would add it (Option B's design is outlined in the domain model).
- **Overrides could become routine:** the audit trail and bolt 014's completion summary ("all within tolerance = NO") make them visible.

## Related

- **Stories:** 004/008 (detect overshoot and surplus), 004/009 (supervisor override); UI: 006/005 (bolt 013)
- **Requirements:** FR-14, FR-21, D-08, BR-08, A-08, U-01, U-02, U-08, G-07; Workbook Step 24
- **Evidence:** `evidence/STEP-24-overshoot-decision.md`
- **Previous ADRs:** ADR-003 (targets come from the session's recipe snapshot), ADR-004 (OVERRIDDEN records are insert-only)
