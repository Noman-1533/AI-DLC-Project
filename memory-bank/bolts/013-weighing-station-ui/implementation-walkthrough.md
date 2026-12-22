---
stage: implement
bolt: 013-weighing-station-ui
created: 2026-12-22T17:24:22Z
---

## Implementation Walkthrough: weighing-station-ui (bolt 013)

### Summary

The Weigh screen now handles overshoot (story 006/005, Workbook Step 24 UI) as ADR-005 decided:
- **The over-tolerance warning:** red readout and bar, "OVER TOLERANCE — SURPLUS +2.4 g", and a surplus panel, "Surplus +2.4 g (+2.6%) — over tolerance", with the recovery options and **no recalculation**.
- **The Supervisor override key and dialog:**
  - supervisor, masked PIN and mandatory reason;
  - "OVERRIDE REQUESTED — AWAITING SUPERVISOR" on every screen while the dialog is open;
  - "Invalid supervisor PIN" with the PIN cleared;
  - on success, the component is confirmed as OVERRIDDEN and the flow advances, with "✓ 96.4 · OVR" on the rail.

Results:
- `npm run check` is green: 229 client tests (21 new) and 681 server tests.
- **Live check on the dev server:** 96.4 g → panel; Override → dialog with the request status; a wrong PIN → "Invalid supervisor PIN", PIN cleared and reason kept; the training PIN → OVERRIDDEN, Sodium Sulphate active, "3 of 5".
- **Neither PIN appears** anywhere in the dev server's log.

### Structure Overview

- **API client:** four new calls and the bolt 012 fields.
- **Weigh screen:**
  - two new components: `SurplusPanel` and `OverrideDialog`;
  - the override key in `ActionKeys`;
  - the request status in `LiveDisplay`;
  - the OVR marker in `RecipeRail`;
  - the wiring in `WeighView`.

### Completed Work

**API client**
- [x] `client/src/api/station.ts`:
  - `getSupervisors`, `requestOverride`, `cancelOverride` (`POST …/override-request/cancel`, bolt 012 Deviation 1);
  - `override(sessionId, seq, { supervisorId, pin, reason })`. The PIN goes in the body only.
- [x] `client/src/api/types.ts`:
  - the evaluation gains `surplusPctTenths`, `recoveryActions` and `overrideAvailable`;
  - `OverrideRequest` on the live view and on components;
  - the component `result`;
  - the record's `supervisor` and `overrideReason`;
  - `Supervisor`, `OverrideRequestResult`, `OverrideInput`.

**Weigh screen**
- [x] `views/weigh/SurplusPanel.tsx` (new):
  - shown only while the server's zone is OVER;
  - the heading is built from the server's `surplusMg` and `surplusPctTenths`;
  - the server's recovery actions are shown as text (plan decision 1). The prototype's table and its "Proposal: recalculate…" line are not reproduced.
- [x] `views/weigh/OverrideDialog.tsx` (new):
  - the supervisor (a picker when there are several, default preselected; the name when there is one; an error if they can't be loaded);
  - the PIN (`type="password"`, numeric, `autoComplete="off"`, at most 12 characters);
  - the reason (required, 200-character counter);
  - local checks for an empty reason and the 4-12 digit PIN; Escape cancels.
  - **The PIN lives only in this component's state.** It is cleared after any submit that keeps the dialog open, and it is gone when the dialog closes.
- [x] `ActionKeys.tsx`: Supervisor override is enabled when the server says `overrideAvailable` and nothing is in flight; otherwise it is disabled (plan decision 2).
- [x] `LiveDisplay.tsx`: while the server reports `overrideRequest`, the status line reads "OVERRIDE REQUESTED — AWAITING SUPERVISOR".
- [x] `RecipeRail.tsx`: an OVERRIDDEN row reads "✓ {actual} · OVR" (`data-overridden`, in the warning colour; plan decision 4).
- [x] `WeighView.tsx`:
  - **Override key:** `requestOverride`, then the dialog (plan decision 3). A refused request uses bolt 011's messages.
  - **Cancel and Escape:** close, then `cancelOverride`.
  - **Submit** (under the same one-at-a-time lock):

    | Answer | Result |
    |---|---|
    | `201` | The session moves on, the message line confirms the OVERRIDDEN weight, and the same-scale F2 hint is shown when it applies |
    | `403` | "Invalid supervisor PIN" in the dialog |
    | `409 OVERRIDE_NOT_APPLICABLE` | The dialog closes with "Weight now within tolerance — confirm normally" |
    | `409 ALREADY_CONFIRMED` / `OUT_OF_SEQUENCE` | The session is re-read and the dialog closes |
    | anything else | The message is shown in the dialog |

  - **Edge case:** the weight comes back into the band while the dialog is open, so it closes with the same message.
  - **While a dialog is open,** F-keys and scans are off (as with Quit).
- [x] `styles/hmi.css`: the prototype's `.surplus` look with a recovery list, the OVR colour, the dialog fields and the error line.
- [x] `i18n/en.ts`: 24 new texts.

**Tests** (21 new)
- [x] `views/weigh/WeighView.override.test.tsx` (18):
  - **the over state:** zone, status, panel heading and four options, no recalculation text, Confirm off, override on;
  - **the panel hides** on recovery;
  - **override not offered** when offline, with a wrong dyestuff or with no container;
  - **a refused request** shows a message and no dialog;
  - **the dialog:**
    - a masked PIN, the request status, the weight line;
    - local validation (nothing sent);
    - wrong PIN: cleared, reason kept, dialog open;
    - success: OVR on the rail, flow advances, message;
    - `409` closes; `503` is shown in the dialog;
    - the live view back in the band closes it;
    - Cancel and Escape withdraw the request, and re-opening shows an empty PIN;
    - F-keys and scans ignored while open;
  - **supervisors:** the picker with the default; a load failure;
  - **console spies** during a wrong and a right override never see the PIN, nor does the page HTML.
- [x] `api/station.test.ts` (+3): the four routes; the PIN is in the body, never in the URL.
- [x] Updated:
  - the fixtures: new fields; `serverLive` copies the server's surplus %, recovery actions and override availability, plus an `overrideRequest` option;
  - the bolt 011 test literals;
  - the layout test, where the override key is now enabled at 0 g (see Finding).

### Key Decisions

- **The "back in the band" edge case is handled during render,** with React's "adjust state when inputs change" pattern rather than an effect (the project's lint rule forbids `setState` in effects). It runs once, on the transition.
- **Cancel closes the dialog at once** and withdraws the request in the background; a failed cancel is harmless, because the server also drops a stale request when the weight is back in the band.

### Deviations from Plan

None.

### Findings for Review

1. **At 0 g, Supervisor override is enabled.**
   - The server reports `overrideAvailable` for every reading outside the band, including 0 g, because ADR-005 allows an override **below** tolerance (U-02 = both sides).
   - So a supervisor could, with a PIN and a reason, confirm an empty container.
   - That follows the approved rule. If you want a floor (e.g. not below 90 % of target, or not at 0 g), it is a one-line change in the server's `overrideAvailable`, plus a note in ADR-005.
2. **At narrower screen widths the key row wraps:** at 1 024 px, Supervisor override moves to a second row under the surplus panel. At 1 280 px all four keys fit on one row, as in bolt 011's evidence. That is the existing flex layout, not new.

### Dependencies Added

None.

### Developer Notes

- **The dev database:** B-24187 has Yellow RGB OVERRIDDEN at 96.4 g from the live check (Blue and Red confirmed, Sodium Sulphate active). `npm run db:reset` clears it.
- **The dev server is running** (background task).
- **Planned for the Test stage:** `STEP-24-overshoot-ui.png` (three moments, built server and client on the test database; plan decision 6).
