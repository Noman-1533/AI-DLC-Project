---
stage: test
bolt: 011-weighing-station-ui
created: 2026-12-22T15:50:00Z
---

## Test Report: weighing-station-ui (bolt 011)

### Summary

- **Tests:**
  - 208/208 client tests pass (17 files, Vitest + React Testing Library), 35 more than before this bolt (173).
  - 616/616 server tests pass in the default run, and the process test (`npm run test:process`, NFR-3 durability) passes: 1/1.
  - The full gate `npm run check` passes.
- **Coverage:** not measured for the client, as in bolts 008 and 009 (no coverage provider is installed). Every new module has its own tests or is covered through `WeighView`.
- **Live UI run (Workbook Step 23):** all five Teal 4C components were weighed and confirmed through the station UI. The weights came from the simulation panel; OK was F1 and Re-tare F2. Recorded as `STEP-23-five-component-demo.mp4`.
- **Evidence:**
  - `STEP-25-confirmation.png`
  - `STEP-23-five-component-demo.mp4` and `.txt`
  - `STEP-21-scale-switch.png`
  - `STEP-22-tolerance-ui.png`

  The last two were deferred from bolt 009.

### Test Files

- [x] `client/src/views/weigh/WeighView.actions.test.tsx` (29, new):
  - **The OK matrix:** 93.4 / 93.5 / 94.0 / 94.5 / 94.6 g, scale offline, and a wrong dyestuff (whose warning stays).
  - **Confirm at 94.2 g:** "✓ 94.2" on the rail, Sodium Sulphate active, "3 of 5", no extra session re-read.
  - **F1:** only while OK is enabled, and a held key doesn't repeat.
  - **No double submit:** keys disabled in flight; a second tap and F1 are ignored.
  - **Refusals:** `422` "Out of tolerance", plus OUT_OF_RANGE, SCALE_UNAVAILABLE, CONTAINER_MISSING, IDENTITY_NOT_VERIFIED (mismatch / scan required) and an unknown code.
  - OUT_OF_SEQUENCE → the session is re-read; a failed next tare → the F2 message.
  - **Same-scale F2 hint:** shown from Blue to Red, cleared by F2; not shown from Yellow to Sodium.
  - **Re-tare:** the key and F2; the readout follows to 0; the offline message.
  - **Quit dialog:** No, Escape, F4; F1, F2 and scans are ignored while it's open; Yes → quit → back to the queue.
  - **Scans:** DYE-4471 verified (with the badge) and DYE-2204 mismatch.
  - **All confirmed:** the panel appears, polling stops, and Back to queue works.
  - Pending rail rows are not interactive.
- [x] `client/src/api/station.test.ts` (+4): retare, verify (with the code), confirm (**no body**) and quit; ids URL-encoded.
- [x] `client/src/hooks/useLiveWeight.test.tsx` (+2): polling stops once the server reports every component confirmed; no polling while disabled.
- [x] Updated in Implement:
  - `WeighView.test.tsx`: Re-tare and Quit enabled; rail rows "✓ 1240.0";
  - `App.test.tsx` and `QueueView.test.tsx`: the start result carries `tare`;
  - the fixtures: new fields, and `serverLive` with verification and the required-scan option.
- [x] Server: unchanged. The durability test moved to `npm run test:process` (Implement, Deviation 2) and was run in this stage: it passed.

### Acceptance Criteria Validation

Story 006/004:
- ✅ **AC1, OK disabled when `canConfirm` is false (93.4 g, 94.6 g, offline, wrong dyestuff), enabled at 93.5 / 94.0 / 94.5 g:** RTL matrix; `STEP-22-tolerance-ui.png` shows the five values live.
- ✅ **AC2, OK or F1 confirms; the rail shows "✓ 94.2", the next component activates, "n of 5" goes up:** RTL test; `STEP-25-confirmation.png` (Yellow RGB ✓ 94.2, "3 of 5", Sodium Sulphate active on the 32 kg floor scale, "Remazol Yellow RGB confirmed: 94.2 g").
- ✅ **AC3, Re-tare or F2 → the readout returns to 0:**
  - RTL test;
  - in the Step 23 run, F2 after each same-scale swap answered "Scale tared";
  - in the Step 21 image, the readout shows 0.000 kg after the automatic tare.
- ✅ **AC4, Quit or F4 → confirmation; on yes, V1 shows the batch as WEIGHING:** RTL tests; checked live in Implement (B-24187 WEIGHING on V1).
- ✅ **AC5, scanning DYE-4471 → "✓ verified"; DYE-2204 → "Wrong dyestuff — expected DYE-4471":** RTL test; Step 23 log and video (scan through the panel's wedge, OK disabled after the mismatch).
- ✅ **AC6, primary keys ≥ 62 px with F-key hints:** measured in Chrome: all four keys are **62 px** high, with F1 / F2 / F4 hints (Step 23 log).
- ✅ **AC7, a pending rail row changes nothing when touched:** RTL test (no interactive element; a click leaves the active component).
- ✅ **Edge case, a `422` shows "Out of tolerance" and re-renders from the latest evaluation:** RTL test.
- ✅ **Technical notes, keys disabled in flight; F-keys bound only on the active view:** RTL tests (in-flight lock; F-keys ignored while the Quit dialog is open; the hook is mounted only with V2).

Bolt expected outcome:
- ✅ **All five components weighed and confirmed through the UI with the simulation panel:** `STEP-23-five-component-demo.mp4`, ending on "All components weighed" with the rail "✓ 1241.5 | ✓ 385.8 | ✓ 94.2 | ✓ 24.050 | ✓ 9.580".
- ✅ **Confirm disabled at 93.4 / 94.6 g, enabled at 93.5 / 94.0 / 94.5 g:** `STEP-22-tolerance-ui.png`.

Workbook:
- ✅ **Step 23 (five-component demo):**
  - `evidence/STEP-23-five-component-demo.mp4`: 43 s, 1280×1040, H.264, recorded from headless Chrome and encoded with ffmpeg-static in the scratch folder;
  - `STEP-23-five-component-demo.txt`: the step log;
  - the server-side run from bolt 010 is in `STEP-23-progression-log.txt`.
- ✅ **Step 25 (confirmation UI):** `evidence/STEP-25-confirmation.png`. The server-side transaction is in `STEP-25-transaction.json` (bolt 010).
- ✅ **Step 21 (scale switch) and Step 22 (tolerance UI), deferred from bolt 009:** `STEP-21-scale-switch.png` and `STEP-22-tolerance-ui.png`.

### Issues Found

1. **None in the bolt's code during this stage.** One design issue was found and fixed in Implement: the "confirmed" message hid the F2 hint.
2. **The gate is sensitive to this machine's stalls.** Two `npm run check` runs in Implement failed with 5 s clean-up timeouts; all later runs passed, with no lock waits. See the implementation walkthrough.
3. **Cosmetic:** `STEP-21-scale-switch.png` has an empty dark area below the two screenshots (the composite page keeps the viewport height). The content is complete.
4. **At 93.4 g the status line says "DISPENSE — 0.6 g REMAINING"** (zone NEAR, by D-05, as approved in bolts 007 and 009). OK is disabled, as the Workbook requires.

### Notes

- **Where the evidence ran:** a built server serving the built client on the **test database** (port 3988), as in plan decision 8. The dev database is untouched; B-24187 there has Blue and Red confirmed. Run `npm run db:reset` yourself for a clean dev demo.
- **Evidence tooling:** `ffmpeg-static` is installed only in the scratch folder (plan decision 6); nothing was added to the project. The capture script is `capture-011.mjs` in the scratch folder.
- **The dev server is stopped.** The evidence server was stopped after the capture.
