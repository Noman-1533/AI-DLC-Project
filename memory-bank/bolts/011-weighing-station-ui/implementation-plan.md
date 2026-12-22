---
stage: plan
bolt: 011-weighing-station-ui
created: 2026-12-22T13:20:00Z
---

## Implementation Plan: weighing-station-ui (bolt 011)

### Objective

Make the V2 Weigh screen's keys work, for story 006/004:
- **OK · Confirm (F1)**, **Re-tare (F2)** and **Quit (F4)**, through bolt 010's command routes;
- **scan to verify** with the keyboard-wedge scanner.

The server stays the only judge: OK · Confirm is enabled exactly when the live answer says `canConfirm`. Every refusal the server gives is shown as a message, never second-guessed. With the simulation panel, all five Teal 4C components can then be weighed and confirmed through the UI. That serves Workbook Step 23 (five-component demo) and Step 25 (confirmation UI).

The Supervisor override key stays disabled; it belongs to bolt 013 (story 006/005). The done view (V3) belongs to bolt 016 (story 006/006).

### Deliverables

**API client** (`client/src/api/`)
- `station.ts`: `retare`, `verifyScan`, `confirm` and `quit`, each for `(sessionId, seq)`. `startSession` also returns the server's `tare`.
- `types.ts`:
  - session components gain `colour`, `actualMg` and `verification`;
  - `LiveView` allows the "all confirmed" answer (`activeSeq: null` and nulls) and carries `verification`;
  - `BlockedBy` gains IDENTITY_MISMATCH and IDENTITY_NOT_VERIFIED;
  - result types for the four commands.

**Weigh screen** (`client/src/views/weigh/`)
- `ActionKeys.tsx`: the three keys call handlers.
  - OK · Confirm is enabled only when `canConfirm` is true **and** no request is in flight.
  - Re-tare and Quit are enabled while a component is active and nothing is in flight.
  - Override stays disabled.
- `useWeighKeys.ts` (new hook): F1 / F2 / F4 on the window, bound only while V2 is mounted and no dialog is open.
  - Each key works only if its button is enabled.
  - The browser's own F1 (help) and the repeat of a held key are suppressed.
- `QuitDialog.tsx` (new): a confirmation dialog inside the device frame (decision 3). Yes quits; No or Escape closes it.
- `WeighView.tsx`:
  - **Handlers:**
    - confirm → re-render from the returned session, so the rail row shows "✓ 94.2", the next component is active and "n of 5" goes up;
    - re-tare → the readout returns to 0 on the next poll;
    - quit → back to V1, where the batch shows WEIGHING.
  - **Scanner:** listens on V2 and calls verify.
  - **Messages:** one message line under the keys (decision 4).
- `ComponentHeader.tsx`: a verification badge, "✓ verified" (story 004 AC5). "Wrong dyestuff — expected DYE-4471" is shown in the message line and stays while the server reports MISMATCH.
- `RecipeRail.tsx`:
  - confirmed rows show "✓ 1241.5" (from `actualMg`) instead of "✓ CONFIRMED";
  - the swatch takes the session's own colour, with the recipe colour and then grey as fallbacks.
- **All confirmed:** the rail shows "5 of 5 components weighed", and V2 shows a plain "All components weighed" panel with no keys. Polling stops (decision 5).

**Shell and simulation panel**
- `App.tsx`: quit returns to V1 (the queue is read again on mount).
- `SimulationPanel.tsx`: copes with no active component (scale controls disabled).

**Texts:** `i18n/en.ts` gets the new messages, buttons and dialog texts.

**Tests** (Vitest + RTL, mocked API), listed in the Test Plan below.

### Dependencies

- **Bolt 010's command routes:** `POST /api/station/sessions/{id}/components/{seq}/retare|verify|confirm|quit`, the extended session and live views, and the `tare` on start.
- **Bolt 009's Weigh screen**, `useLiveWeight`, `useScannerInput` and the simulation panel.
- **No new libraries.**
- **For the Step 23 video only:** a tool to make an `.mp4` (decision 6).

### Technical Approach

- **One in-flight lock per screen.** While a command is pending, every key and F-key is disabled, so a double tap sends one request. The server also refuses a duplicate with `409 ALREADY_CONFIRMED`; the UI then re-reads the session.
- **Confirm sends no weight** (T-05). After a `201`, V2 takes `session` from the answer. Live polling then follows the new active component, and the existing "re-read once" guard is set so it doesn't re-read again.
- **Refusals are messages, then a re-render from the server's state:**

  | Server answer | Message |
  |---|---|
  | `422 OUT_OF_TOLERANCE` | "Out of tolerance" (story edge case) |
  | `422 OUT_OF_RANGE` | "Reading out of range" |
  | `409 IDENTITY_NOT_VERIFIED` | "Wrong dyestuff — expected {code}", or "Scan the dyestuff code first" when the scan is required |
  | `409 CONTAINER_MISSING` | "No container assigned" |
  | `503 SCALE_UNAVAILABLE` | "Scale offline — try again" |
  | `409 ALREADY_CONFIRMED` / `OUT_OF_SEQUENCE` | the session is re-read and the screen moves to where the server is |
  | anything else | "Action failed ({code})" |

- **Scan to verify:**
  - VERIFIED → the "✓ verified" badge;
  - MISMATCH → "Wrong dyestuff — expected DYE-4471";
  - NOT_A_DYESTUFF_CODE → "Scan the dyestuff code".

  The badge follows `live.verification`, so it stays correct after a quit-and-resume or a scan from another tab.
- **Polling stops once every component is confirmed.** The live answer has no reading then.

### Decisions to Approve

1. **Tare after a confirm (the open finding from bolt 010).**
   - The server tares the next component's scale right after the commit, while the confirmed material is still on that scale. When the next component uses the same scale, the operator must take the full container off, put the empty one on and press **Re-tare (F2)**.
   - **Proposal: keep the server as it is (option a).** After a confirm whose next component is on the same scale, V2 shows "Place the next empty container, then Re-tare (F2)". The hint stays until F2 is pressed or the component changes.
   - When the next component moves to the other scale, no hint is shown; the new scale was tared empty.
   - Options b (tare only on a scale change) and c (no tare after a confirm) both still need F2 on the same scale, and both would change bolt 010.
2. **Re-tare is allowed in every state of an active component,** including over tolerance (bolt 010). It is not offered when the scale is offline (the server would answer `503`); the key stays enabled and the `503` message explains.
3. **The Quit confirmation is a small dialog inside the device frame.** The prototype has none; the story asks for one.
   - Text: "Quit {component}? The weight on the scale is discarded. The batch stays WEIGHING and can be resumed."
   - Buttons: "Yes, quit" and "No, keep weighing". Escape means No.
   - It reuses the operator picker's dialog style.
4. **One message line under the keys** (`role="status"`; `role="alert"` for refusals) shows the last result. It clears on the next action or when the component changes. The status line above (zone text) stays the server's live verdict.
5. **After the last confirm** (until bolt 014 completes the batch and bolt 016 adds the done view), V2 keeps the rail at "5 of 5 components weighed" and shows "All components weighed", with **Back to queue** as the only key. No completion, total or ticket is invented here.
6. **The Step 23 video** (`STEP-23-five-component-demo.mp4`) needs an encoder, and none is installed.
   - **Proposal:** I record frames from headless Chrome (as in bolts 008 and 009), and you approve installing the `ffmpeg-static` npm package **in my scratch folder only**, not in the project. That package downloads an ffmpeg binary.
   - **Alternatives:** you record the screen yourself with your own recorder, or I deliver an animated `.webp`/`.gif` instead of `.mp4`.
7. **Bolt 009's deferred screenshots come here:** `STEP-21-scale-switch.png` (Yellow RGB on 3 kg → Sodium Sulphate on 32 kg) and `STEP-22-tolerance-ui.png` (93.4 / 93.5 / 94.0 / 94.5 / 94.6 g), now that confirm works in the UI.
8. **Evidence runs against the dev server.** Bolt 010's smoke session is still in the dev database. Prisma refuses `migrate reset` when an agent runs it, so **you run `npm run db:reset` once** before the Test stage for a clean B-24187. Otherwise I capture against a separate server on the test database, as in bolt 010.

### Acceptance Criteria

Story 006/004:
- [ ] OK · Confirm is disabled when `canConfirm` is false (93.4 g, 94.6 g, scale offline, wrong dyestuff), and enabled at 93.5, 94.0 and 94.5 g.
- [ ] OK or F1 calls confirm. The rail row becomes "✓ 94.2", the next component activates, and "n of 5" goes up.
- [ ] Re-tare or F2 calls re-tare, and the readout returns to 0.
- [ ] Quit or F4 opens a confirmation. On yes, quit is called and V1 shows the batch as WEIGHING.
- [ ] Scanning DYE-4471 on V2 shows "✓ verified"; scanning DYE-2204 shows "Wrong dyestuff — expected DYE-4471".
- [ ] The primary keys are ≥ 62 px high and show their F-key hints.
- [ ] Touching a pending, non-next rail row changes nothing.
- [ ] Edge case: a confirm the server refuses (`422`) shows "Out of tolerance" and re-renders from the latest evaluation.
- [ ] Technical notes: the keys are disabled while a request is in flight, and F-keys are bound only on the active view.

Bolt:
- [ ] All five components can be weighed and confirmed through the UI with the simulation panel.
- [ ] `npm run check` is green.

### Test Plan (Test stage)

- **RTL:**
  - the enable/disable matrix (5 Step 22 weights × online / offline × identity);
  - F1 / F2 / F4 (including disabled keys and an open dialog);
  - the in-flight lock (a slow confirm, a second tap ignored);
  - the Quit dialog (yes, no, Escape);
  - the scan messages;
  - each refusal message;
  - confirm progression on the rail;
  - the same-scale re-tare hint;
  - the all-confirmed state.
- **API client tests** for the four new calls.
- **Evidence:**
  - `STEP-25-confirmation.png`: Yellow RGB confirmed at 94.2 g, with the rail at "3 of 5";
  - `STEP-23-five-component-demo.mp4` (decision 6);
  - `STEP-21-scale-switch.png` and `STEP-22-tolerance-ui.png` (decision 7);
  - the key height measured in the browser.
