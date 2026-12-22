---
stage: implement
bolt: 011-weighing-station-ui
created: 2026-12-22T14:45:00Z
---

## Implementation Walkthrough: weighing-station-ui (bolt 011)

### Summary

The V2 Weigh screen's keys now work (story 006/004):
- **OK · Confirm (F1)**, **Re-tare (F2)** and **Quit (F4)** call bolt 010's command routes;
- the keyboard-wedge scanner **verifies the dyestuff** on V2.

The server stays the only judge. OK · Confirm follows the live `canConfirm`; every refusal is shown as a message, and the screen keeps rendering the server's state.

- **Tests:** `npm run check` is green: 206 client tests (33 new) and 616 server tests in the default run.
- **Process test:** the durability test now runs on its own with `npm run test:process` (Deviation 2). It passes.
- **Live check on the dev server:** F1 confirmed Red RB at 385.8 g; the rail showed "✓ 385.8" and "2 of 5"; the F2 hint appeared; the wrong and right scans; Quit returned V1 with B-24187 WEIGHING.

### Structure Overview

- **API client:** four new calls and the extended types.
- **Weigh screen:**
  - `WeighView` gains the handlers, the one-at-a-time lock, the message line, the scanner and the all-confirmed panel;
  - `ActionKeys` gets real actions;
  - new `useWeighKeys` hook (F1 / F2 / F4) and `QuitDialog`;
  - `ComponentHeader` gets the verified badge;
  - `RecipeRail` shows the recorded weight.
- `useLiveWeight` can be switched off and reports "all confirmed".

### Completed Work

**API client**
- [x] `client/src/api/station.ts`:
  - `retare`, `verifyScan`, `confirm` and `quit`, each `POST …/sessions/{id}/components/{seq}/{action}`;
  - `confirm` sends **no body** (T-05);
  - `startSession` returns `StartSessionResult` (with `tare`);
  - `getLive` may return the "all confirmed" answer.
- [x] `client/src/api/types.ts`:
  - `Verification`; components gain `colour`, `actualMg` and `verification`;
  - the two identity `blockedBy` values;
  - `LiveView.verification` and `LiveViewDone`;
  - `TareOutcome`, `WeighingRecord`, and the result types of the four commands.

**Weigh screen**
- [x] `client/src/views/weigh/WeighView.tsx`:
  - **One command at a time:** a ref-backed lock, so a fast second tap or F1 is dropped. All keys show as disabled while a command is in flight.
  - **Confirm:** takes the session from the `201`, and marks it so the progression re-read doesn't fire again. Then it shows one of:
    - "{name} confirmed: {weight}";
    - the F2 hint, when the next component uses the same scale (plan decision 1);
    - "The scale was not tared ({code}) — press Re-tare (F2)", when the next tare failed.
  - **Re-tare:** "Scale tared", and the hint clears.
  - **Quit:** opens the dialog; Yes → `quit` → `onLeave` (V1).
  - **Scan:** VERIFIED → "✓ verified — {code}"; MISMATCH → "Wrong dyestuff — expected {code}"; a batch id → "Scan the dyestuff code".
  - **Refusals:**

    | Server answer | Shown |
    |---|---|
    | `422` | "Out of tolerance" / "Reading out of range" |
    | `409 IDENTITY_NOT_VERIFIED` | the mismatch text, or "Scan the dyestuff code first" |
    | `409 CONTAINER_MISSING` | "No container assigned" |
    | `503` | "Scale offline — try again" |
    | `409 ALREADY_CONFIRMED` / `OUT_OF_SEQUENCE` | the session is re-read: "The session moved on — showing the current component" |
    | anything else | "Action failed ({code})" |

  - **Messages belong to one component** (`seq`), so a message never shows on a component it isn't about.
  - **Persistent notes:** while the server reports MISMATCH, the wrong-dyestuff warning stays in the message line.
  - **Stale live answers:** a live answer for a previous component is ignored, so its `canConfirm` can't enable OK on the next one. The progression re-read fires only when the server is *ahead*.
  - **All confirmed:** the rail plus an "All components weighed" panel with Back to queue, and no more polling (plan decision 5).
- [x] `ActionKeys.tsx`:
  - OK is enabled when `canConfirm` is true and nothing is in flight;
  - Re-tare and Quit are enabled when nothing is in flight;
  - Override stays disabled (bolt 013).
- [x] `client/src/hooks/useWeighKeys.ts` (new):
  - F1 / F2 / F4 on the window while V2 is mounted and no dialog is open;
  - the browser's own F-key action is suppressed, and a held key doesn't repeat;
  - a key does nothing while its button is disabled.
- [x] `QuitDialog.tsx` (new): the plan decision 3 texts, Escape = No, focus on No. It reuses the operator picker's dialog style.
- [x] `ComponentHeader.tsx`: the "✓ verified" badge from the server's verification.
- [x] `RecipeRail.tsx`: confirmed rows show "✓ {actual}" (e.g. "✓ 385.8", without the unit, as in the prototype). The swatch takes the session colour, then the recipe colour, then grey.
- [x] `LiveDisplay.tsx`: status lines for the identity blocks ("WRONG DYESTUFF — SCAN THE RIGHT CONTAINER", "SCAN THE DYESTUFF CODE TO CONFIRM").
- [x] `client/src/hooks/useLiveWeight.ts`: an `enabled` flag, and `allConfirmed` (polling stops once the server reports `activeSeq: null`).
- [x] `App.tsx`: `onLeave` returns to V1, which reads the queue again.
- [x] `i18n/en.ts` gets 27 new texts; `styles/hmi.css` gets the badge, message line and done panel styles.

**Tests**
- [x] `views/weigh/WeighView.actions.test.tsx` (new, 29 tests):
  - the Step 22 enable/disable matrix, scale offline, and a wrong dyestuff;
  - confirm at 94.2 g ("✓ 94.2", Sodium Sulphate, "3 of 5", no extra re-read);
  - F1 only while enabled, and no repeat on a held key;
  - no double submit;
  - "Out of tolerance" and the other refusals;
  - OUT_OF_SEQUENCE re-read; next-tare failure;
  - the same-scale F2 hint, and no hint on a scale change;
  - Re-tare and F2, including with the scale offline;
  - the Quit dialog (No, Escape, Yes), with F-keys and scans ignored while it's open;
  - scan verified / mismatch;
  - all confirmed, with polling stopped;
  - pending rail rows not interactive.
- [x] `api/station.test.ts` (+4): the four routes; confirm has no body.
- [x] Updated: the fixtures (new fields; `serverLive` gains verification and the required-scan option), the bolt 009 layout and rail expectations (Re-tare and Quit are now enabled; rows show "✓ 1240.0"), and the start-result mocks in the App and Queue tests.

### Key Decisions

- **The F2 hint replaces the "confirmed" message when the next component is on the same scale.** The confirmed weight is already on the rail, and the hint is what the operator must do next. Found while writing the tests: with both messages, the hint was hidden.
- **The wrong-dyestuff warning appears twice, on purpose:** the server's status line ("WRONG DYESTUFF — SCAN THE RIGHT CONTAINER") and the message line with the expected code ("Wrong dyestuff — expected DYE-4471", the story's exact wording).
- **The message line uses `aria-live`, with `role="alert"` for refusals.** `role="status"` stays unique to the live status line.

### Deviations from Plan

1. **No server change.** Plan decision 1 (keep the tare after a confirm) needed none.
2. **The durability test (bolt 010) is no longer part of `npm run check`.**
   - On this machine `nest build` took 15 s in one run and 111 s in another. The test failed the gate twice: once a cold start went past its 45 s wait, once my own leftover server held its port.
   - It now runs with `npm run test:process` (root and server): a separate `jest.process.config.js`, and the default config ignores `*.process.spec.ts`. Its timeouts are now 5 min for the build and 2 min for the start.
   - Bolt 010's test report recommended this ("move it behind a separate `test:process` script").
   - **It must now be run on purpose.** Each Test stage will run it.

### Dependencies Added

None.

### Developer Notes

- **Dev database:** B-24187 is on Yellow RGB (Blue and Red confirmed; Yellow quit once and verified, then reset by the quit). For clean Step 23 evidence, run `npm run db:reset` yourself before the Test stage (plan decision 8).
- **The dev server is running** (`npm run dev`, background task).
- **The Supervisor override key** is still disabled; bolt 013 brings it.
- **Intermittent timeouts in the gate:** two `npm run check` runs failed with 5 s `beforeEach` timeouts (4 tests, then 2), each in a different server API suite. Every rerun passed, including one that watched Postgres: no query was ever blocked on a lock, and the clean-up normally takes about 80 ms. One failed run reports its suite taking 6260 s, so the machine was paused or overloaded (sleep, antivirus, OneDrive, the dev server starting up). Nothing in the code is changed for this; if it keeps happening, raise the hook timeout in the API suites.
