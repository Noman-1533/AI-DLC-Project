# Workbook Step 24: Overshoot decision

**Decided by:** the human reviewer (team), at the bolt 012 Model checkpoint, 2026-12-22.
**Recorded as:** ADR-005 (`memory-bank/bolts/012-weighing-session/adr-005-overshoot-block-and-recover.md`).
**Scope:** the training implementation of WeighingMS.

## 1. Observed problem

The supplied prototype shows an overshoot as a business question.

- Yellow RGB (target 94.0 g ± 0.5 g) at 96.4 g reads "Surplus +2.4 g (+2.6 %) — over tolerance".
- A panel then proposes "recalculate the remaining components to preserve the shade ratio": Sodium Sulphate 24.000 → 24.624 kg and Soda Ash 9.600 → 9.850 kg. That table is hard-coded in the prototype.
- The prototype says it is "not a specification", and lists "surplus compensation means recalculating the remainder" as an assumption it exists to test.

**Known (approved requirements):**
- An overshoot is a weight above the upper limit; the band is inclusive, so 94.5 g is OK and 94.6 g is over.
- Normal confirmation is blocked while over.
- Bringing the weight back into the band enables confirmation again.
- No automatic recalculation of other components' targets (FR-14).
- A supervisor override needs a PIN and a reason and records the result OVERRIDDEN (FR-21, D-08).

**Assumed or open:**
- What "surplus compensation" means (A-08, high risk; FCI questions Q25-Q26).
- Whether surplus is measured above the target or above the upper limit (U-08).
- Whether an under-tolerance weight can also be overridden (U-02).
- What happens when an overdose cannot be compensated.
- Whether auxiliaries (salt, soda) should scale with the dyes at all.

## 2. Options proposed (the AI did not choose)

| Option | Rule | Impact |
|--------|------|--------|
| **A** | Block and recover: the over component stays unconfirmed; remove material, Re-tare, Quit or supervisor override (OVERRIDDEN); no recalculation | Matches the approved requirements; no recipe value ever changes automatically; an overridden overshoot is accepted as weighed |
| **B** | A, plus a recalculation proposal for the remaining components that a supervisor must approve | Built on the unconfirmed A-08; changes recipe targets mid-batch, the write-back and the ticket; about twice the work |
| **C** | Overshoot must be physically removed; override only below tolerance | Safest for shade, but contradicts approved D-08 / FR-21 |

## 3. Business rule (selected)

> For this training implementation, an overweight component remains unconfirmed and the operator must use one of the defined recovery actions: remove material back into the tolerance band, Re-tare and weigh again, Quit the component, or ask a supervisor to override with their PIN and a reason (result OVERRIDDEN). No automatic recipe recalculation is performed. Surplus is measured above the target (weighed − target, and % of target). A supervisor may override a weight on either side of the band, but never a wrong dyestuff, an out-of-range reading or an offline scale.

**Option A, with U-08 = above target and U-02 = both sides.**

## 4. Implementation (bolt 012)

- **Live evaluation while over:**
  - `surplusMg` and `surplusPctTenths` (integers; 96.4 g → 2 400 mg and 26, shown as +2.6 %);
  - the recovery actions;
  - `overrideAvailable`.
- **Normal confirm** while over: `422 OUT_OF_TOLERANCE` (from bolt 010, unchanged).
- **OVERSHOOT** audit event, once per episode.
- **Override request** (`POST`/`DELETE …/override-request`): the screens show "OVERRIDE REQUESTED — AWAITING SUPERVISOR".
- **Supervisor override** (`POST …/override`, body `{ supervisorId, pin, reason }`):
  - `409 OVERRIDE_NOT_APPLICABLE` in the band;
  - `403 INVALID_SUPERVISOR_PIN` for a wrong PIN (OVERRIDE_REFUSED is logged);
  - `400` for an empty reason;
  - `201` with an OVERRIDDEN record (supervisor and reason), the OVERRIDE and COMPONENT_CONFIRMED events, and progression to the next component.
- **The PIN** is hashed (scrypt); it never appears in logs, answers or audit events.
- **No code path** changes another component's target.

## 5. Test

Run in the bolt 012 Test stage, 2026-12-22. **Evidence:** `STEP-24-overshoot-test.png` (41/41 tests: the Step 24 API tests through the real dummy scales, plus the domain rules).

| Rule | Shown by |
|------|----------|
| Yellow RGB at 96.4 g → surplus 2 400 mg (+2.6 %), the four recovery actions, override available; a normal confirm gets `422 OUT_OF_TOLERANCE` | API test "Yellow RGB at 96.4 g …"; domain "SurplusPolicy" and "evaluation while over" |
| 94.5 g is OK (inclusive band), 94.6 g is over (+0.6 g / +0.6 %) | API and domain boundary tests |
| Removing material back into the band → OK and confirmable | API test "removing material back into the band …" |
| One OVERSHOOT audit event per episode, even with several screens polling; a new one after leaving OVER or after a re-tare | API tests (concurrent polls) |
| **No other component's target changes** (no recalculation) | API test "no other component target changes during an overshoot or an override" |
| Override: `409` in band, `403` wrong PIN (OVERRIDE_REFUSED logged, no record), `400` for an empty reason or a bad PIN, `201` OVERRIDDEN with supervisor and reason, then the next component | API tests under "supervisor override" |
| Override below the band (93.4 g) → `201` (U-02 = both sides) | API test "an under-tolerance weight can be overridden too" |
| Never for a wrong dyestuff (`409`), an over-capacity reading (`422`) or an offline scale (`503`) | API tests |
| The PIN never appears in a log line, an answer or an audit event | API test with a capturing logger, console and stdout/stderr spies |
| An OVERRIDDEN record survives a hard kill right after the `201` | `npm run test:process` (NFR-3) |

`STEP-24-overshoot-ui.png` (the overshoot panel on V2) comes with bolt 013.
