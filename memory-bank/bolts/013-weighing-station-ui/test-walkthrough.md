---
stage: test
bolt: 013-weighing-station-ui
created: 2026-12-22T17:39:23Z
---

## Test Report: weighing-station-ui (bolt 013)

### Summary

- **Tests:** 229/229 client tests pass (18 files, Vitest + React Testing Library), 21 more than before this bolt (208). 681/681 server tests pass (no server change in this bolt). The full gate `npm run check` passes.
- **Coverage:** the client's is not measured, as in bolts 008, 009 and 011 (no coverage provider is installed). Every new module has its own tests: `SurplusPanel` and `OverrideDialog` through `WeighView`, the way the operator uses them.
- **Live checks:**
  - **On the dev server (Implement):** the panel at 96.4 g; the request status; a wrong PIN rejected with the PIN cleared and the reason kept; the training PIN gave OVERRIDDEN, the flow advanced and the rail showed "✓ 96.4 · OVR".
  - **On the evidence run (built server and client on the test database):** the same flow end to end.
  - **The PIN** is in neither the dev server's log (608 lines) nor the page.
- **Evidence:** `evidence/STEP-24-overshoot-ui.png`, three moments (panel, dialog, after the override).

### Test Files

- [x] `client/src/views/weigh/WeighView.override.test.tsx` (18, new):
  - **The over state (AC1):** red zone; "OVER TOLERANCE — SURPLUS +2.4 g"; the panel heading "Surplus +2.4 g (+2.6%) — over tolerance" and its four options; no recalculation text; Confirm disabled; override offered.
  - **Recovery (AC2):** the panel hides, Confirm is enabled, override is no longer offered.
  - **Override not offered (AC3):** in the band, scale offline, wrong dyestuff, no container.
  - **A refused request:** message, no dialog.
  - **The dialog (AC4):** a masked PIN (`type="password"`, `autoComplete="off"`), the weight line, and the status "OVERRIDE REQUESTED — AWAITING SUPERVISOR" from the server's request.
  - **Local validation:** an empty reason or a malformed PIN sends nothing; the PIN is cleared.
  - **Wrong PIN (AC5):** "Invalid supervisor PIN"; the PIN is cleared, the reason kept, the dialog stays; the call carries supervisor, PIN and trimmed reason.
  - **Correct PIN (AC6):** "✓ 96.4 · OVR" (`data-overridden`), Sodium Sulphate active, the OVERRIDDEN message.
  - **`409 OVERRIDE_NOT_APPLICABLE`:** the dialog closes with "Weight now within tolerance — confirm normally". A `503` is shown in the dialog.
  - **Edge case:** the live weight back in the band closes the dialog with the same message.
  - **Cancel and Escape (AC7):** the request is withdrawn, and re-opening shows an empty PIN.
  - **While open:** F1, F2 and scans do nothing.
  - **Supervisors:** several → a picker with the default preselected; a load failure → a message, and Confirm override disabled.
  - **NFR-13:** `console` spies during a wrong and a right override never contain the PIN, nor does the page HTML.
- [x] `client/src/api/station.test.ts` (+3):
  - `getSupervisors`;
  - `requestOverride` → `…/override-request`; `cancelOverride` → `…/override-request/cancel`;
  - `override` → `…/override`, with the PIN in the body and never in the URL.
- [x] Updated in Implement: the fixtures (bolt 012 fields; `serverLive` copies the server's surplus %, recovery actions and override availability) and bolt 011's literals. The layout test now expects the override key enabled at 0 g (Implement Finding 1, approved).

### Acceptance Criteria Validation

Story 006/005:
- ✅ **AC1, Yellow RGB at 96.4 g → red readout and bar, status "OVER TOLERANCE — SURPLUS +2.4 g", the panel "Surplus +2.4 g (+2.6%) — over tolerance" with the recovery options; Confirm disabled:** RTL test; `STEP-24-overshoot-ui.png` frame 1.
- ✅ **AC2, material removed into the band → the panel hides and Confirm is enabled again:** RTL test.
- ✅ **AC3, within tolerance → Supervisor override not offered:** RTL tests (also offline, wrong dyestuff, no container).
- ✅ **AC4, override touched → a dialog asks for the masked PIN and a mandatory reason; the status shows "OVERRIDE REQUESTED — AWAITING SUPERVISOR":**
  - RTL test;
  - evidence frame 2 shows the dialog;
  - the status line is checked in the page during the capture. In frame 2 it sits behind the dialog.
- ✅ **AC5, wrong PIN → "Invalid supervisor PIN"; no record; the PIN field cleared:** RTL test; live check (the dialog stayed open, the PIN was empty, the reason kept). No record is the server's guarantee (bolt 012 API test).
- ✅ **AC6, correct PIN and reason → confirmed as OVERRIDDEN, the flow advances:** RTL test; live check; evidence frame 3.
- ✅ **AC7, the PIN never stored (state cleared on close) or logged:** RTL tests (re-opening shows an empty PIN; console and page HTML scans); evidence run ("PIN in page HTML: false"); the dev server log.
- ✅ **Edge case, the weight returns to the band while the dialog is open → it closes with "Weight now within tolerance — confirm normally":** RTL tests (the live view, and a `409` at submit).

Bolt expected outcome:
- ✅ **A simulated overshoot shows the panel; removal hides it; an override confirms as OVERRIDDEN:** RTL tests, live check and evidence.

Workbook Step 24:
- ✅ `STEP-24-overshoot-decision.md` (bolt 012), `STEP-24-overshoot-test.png` (bolt 012), `STEP-24-overshoot-ui.png` (this bolt). All three Step 24 evidence files now exist.

### Issues Found

1. **None in the bolt's code during this stage.**
2. **Evidence frame 2:** the dialog covers the status line behind it, so the picture doesn't show "OVERRIDE REQUESTED — AWAITING SUPERVISOR". The capture script checked the text in the page before taking the frame. It is also visible in the live-check screenshot from Implement, behind the dimmed overlay.
3. **Evidence frame 3** shows Supervisor override enabled at 0.000 kg on Sodium Sulphate: the approved consequence of ADR-005 (Implement Finding 1).
4. **Still open:** the key row wraps at 1 024 px (Implement Finding 2).

### Notes

- **Where the evidence ran:** a built server serving the built client on the test database (port 3988), stopped afterwards. Blue RSPL and Red RB were confirmed through the API first.
- **The training PIN** was read from the README by the capture script and never printed.
- **The dev database** still has the live check's OVERRIDDEN Yellow RGB; `npm run db:reset` clears it. The dev server is stopped.
