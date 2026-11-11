---
stage: test
bolt: 009-weighing-station-ui
created: 2026-11-10T13:38:30Z
---

## Test Report: weighing-station-ui (bolt 009)

### Summary

- **Tests:** 173/173 client tests pass (16 files, Vitest + React Testing Library), 86 more than at the end of bolt 008's Implement check. The full gate `npm run check` passes: format, lint, typecheck, 519 server tests and 173 client tests.
- **Coverage:** not measured, as in bolt 008 (no coverage provider is installed). Every new module has its own test file. The V2 parts (`RecipeRail`, `ComponentHeader`, `LiveDisplay`, `ActionKeys`) are tested through `WeighView`, the way the operator sees them.
- **A bug found and fixed:** a failed session re-read (when the server moves on to the next component) was never retried. The progression effect depended on the active-component number, which stays the same from one poll to the next, so the effect never ran again. It now runs on every live answer and keeps the "once" guard (`WeighView.tsx`). A test covers it.
- **Evidence:** `STEP-20-weigh-screen.png`, `STEP-21-scale-api.png` and `STEP-21-scale-api.txt`, captured from headless Chrome against `npm run dev`.

### Test Files

- [x] `client/src/format.test.ts` - 28 tests:
  - g with 1 decimal and kg with 3 (94.0, 93.5, 1653.3, 24.000, 0.120, 1.850, …);
  - rounding half away from zero; a true minus sign, with no sign on a value that rounds to zero; the unit fallback;
  - `parseToMg` accepts "93.4", "93,5", "24.12" kg, …, and refuses empty input, letters, negatives, too many decimals, "1e3" and "1.2.3".
- [x] `client/src/api/station.test.ts` - 8 tests (4 new): `getSession`, `getLive` (Workbook Step 21: the weight comes from the API), `getRecipe`, URL-encoded ids.
- [x] `client/src/api/sim.test.ts` - 5 tests:
  - dispense, overshoot, set weight and remove on the scale given;
  - scan returns the wedge keystrokes; reset;
  - the five fault switches, each with its own path and field (`offline` / `unavailable`); reading all five.
- [x] `client/src/hooks/useLiveWeight.test.tsx` - 4 tests with fake timers:
  - polls at once, then every 100 ms (11 calls in 1 s);
  - sequential: a slow answer delays the next poll, so requests never pile up;
  - a failed poll gives its error code and polling goes on; the next answer clears it;
  - stops on unmount.
- [x] `client/src/views/weigh/WeighView.test.tsx` - 20 tests:
  - **Layout (Step 20):**
    - the Blue RSPL rail, header, badge, readout, caption "0 TOLERANCE ±6.0 g (1234.0 – 1246.0) 1653.3 g", status and the four keys (all disabled at 0 g);
    - swatch colours from the station recipe, grey when the recipe read fails;
    - "✓ CONFIRMED" rows and "2 of 5 components weighed";
    - the rail has no buttons or links.
  - **Yellow RGB (Steps 21-22):**
    - at 60 g: "Still to weigh 34.0 g", "DISPENSE — 34.0 g REMAINING", caption "TOLERANCE ±0.5 g (93.5 – 94.5) 125.3 g", zone under, fill 48 %, the header "DYE-4471 · LOT 2026-0387 · CONTAINER C-12 · TARE 214.0 g";
    - the Step 22 table: 93.4 near / cannot confirm; 93.5, 94.0 and 94.5 ok / can confirm; 94.6 over "SURPLUS +0.6 g" / cannot confirm;
    - band and target line placed from the server limits;
    - the UI follows the server's verdict even when it disagrees with the numbers.
  - **Blocked states:**
    - scale offline (readout and status "SCALE OFFLINE", Confirm disabled), then recovery with the same component;
    - reading out of range; no container assigned (status and header);
    - the live read failing ("NO DATA" and the code).
  - **Sodium Sulphate (kg, Step 21 switch):**
    - 23.880 kg within tolerance, "Still to weigh 0.120 kg", caption in kg, tare 1.850 kg, the 32 kg floor badge;
    - when the server moves on from Yellow RGB, the session is re-read once and V2 switches to kg and scale-32kg;
    - a failed re-read is retried.
- [x] `client/src/features/simulation/SimulationPanel.test.tsx` - 25 tests:
  - the "TRAINING SIMULATION" region and the active-component line; without a session the scale controls are disabled and Back to queue is hidden;
  - dispense lands on the active target; overshoot sends target and tolerance;
  - Set weight for 93.4, 93.5, 94.0, 94.5, 94.6 and 60 g;
  - on Sodium Sulphate the inputs are in kg and act on scale-32kg; Remove;
  - four bad inputs are refused locally, and nothing is sent;
  - a failed action shows the server code;
  - Scan types "B-24187" + Enter into the page as key events;
  - the five fault toggles: the state read from the server, each switch, a failed toggle keeping the old state, unreadable states leaving the toggles disabled with a message;
  - Reset re-reads the faults; Back to queue; Hide is remembered and Show brings the panel back; buttons are disabled while an action runs.
- [x] `client/src/App.test.tsx` - 10 tests (updated in Implement): V2 shows the heading and the crumb; the panel's Back to queue returns to V1; the panel is outside `.device`.
- [x] `client/src/architecture.test.ts` - 8 tests (2 new):
  - `/_sim` only in `api/sim.ts`, and only `features/simulation` imports it;
  - no tolerance or zone rule in the UI;
  - plus the bolt 008 checks.
- [x] `client/src/__fixtures__/station.ts`:
  - the five Teal 4C components from the training scenario, `tealSession(activeSeq)` and the recipe;
  - `serverLive()`, which builds a live answer the way the server does. It is test-only, so the UI under test receives realistic verdicts without computing any itself.
- The other 8 files from bolt 008 (73 tests) are unchanged and pass.

### Acceptance Criteria Validation

Story 003 - Weigh screen live readout:

- ✅ **AC1, rail, header, badge and tiles match the prototype:** WeighView layout tests; `STEP-20-weigh-screen.png`
- ✅ **AC2, ~10 Hz updates of readout, bar, band, target line and status, coloured by the server's zone:**
  - useLiveWeight tests (100 ms, sequential); zone tests (`data-zone` drives the colour);
  - `STEP-21-scale-api.png`: 9 polls in 1 s, ~114 ms apart, each a 200;
  - the readout followed the dummy scale's ramp after Remove within one poll.
- ✅ **AC3, Yellow RGB at 60.0 g: "Still to weigh 34.0 g", "DISPENSE — 34.0 g REMAINING", caption ±0.5 g (93.5 – 94.5) … 125.3 g:** WeighView test
- ✅ **AC4, Sodium Sulphate: 32 kg floor, kg with 3 decimals, polling on scale-32kg:** WeighView kg and switch tests. The polled scale is chosen by the server for the active component; the live answer's `scaleId` is scale-32kg.
- ✅ **AC5, scale offline: "SCALE OFFLINE", Confirm disabled; on recovery the weight returns with the component intact:** WeighView offline and recovery tests; live in Implement
- ✅ **AC6, no weight generated client-side, no zone or tolerance rule in the UI:** architecture test; the "server verdict" test; every weight on screen comes from `getLive`.

Story 007 - training simulation panel:

- ✅ **AC1, outside the device frame, "TRAINING SIMULATION", can be hidden (remembered):** App test (outside `.device`); panel tests; screenshot
- ✅ **AC2, dispense and overshoot call `/api/_sim` for the active scale and the readout follows:** panel tests; live in Implement (1268.8 g OVER); STEP-21 evidence (Remove → 638.6 g)
- ✅ **AC3, Set weight (e.g. 93.4 g) makes the scale read exactly that:** panel tests (exact mg); `STEP-20` (1238.6 g set, 1238.6 g shown, 1238600 mg in the API answer)
- ✅ **AC4, Scan types the code as wedge keystrokes + Enter:** panel test
- ✅ **AC5, the five fault toggles apply the fault and the strip reflects it:** panel and sim API tests; live in Implement (Scale 3 kg → SCALE OFFLINE)
- ✅ **AC6, Reset returns the scenario to the seed:** panel test; live (all toggles released, back to 0 g)
- ✅ **AC7, no HMI component calls `/api/_sim`:** architecture tests

Workbook:

- ✅ **Step 20, Weighing screen:** `STEP-20-weigh-screen.png`. It shows component, code, lot, container, tare, the selected scale, weighed now, still to weigh, target, progress, tolerance, status and the four keys, at 1238.6 g within tolerance.
- ✅ **Step 21, Scale API:** `STEP-21-scale-api.png` / `.txt` show:
  - the browser polling `GET /api/station/sessions/{id}/live`;
  - the server log reading scale-3kg on every poll;
  - the Dummy Scale API `GET /api/scales/scale-3kg/weight` returning the same 638.6 g as the screen.
- ⏳ **Step 21 `STEP-21-scale-switch.png` and Step 22 `STEP-22-tolerance-ui.png`:** deferred to bolt 011 (plan decision 1). Reaching Yellow RGB and Sodium Sulphate live needs Confirm. Their behaviour is covered here by the RTL tests above.

### Issues Found

1. **Fixed - the progression re-read was not retried after a failure** (see Summary).
2. **Observation - polling runs at about 9 Hz, not 10.** The next poll starts 100 ms after the previous answer, so the request time (~14 ms in dev) is added: 114 ms per poll in the evidence. This is inside NFR-1 (≤ 200 ms lag), and it is the intended no-pile-up design. Nothing is changed.
3. **Still open from bolt 008:** the status-poll log noise while OrgaTEX is down.

### Developer Notes

- The capture script resets `/_sim` first and again afterwards, so the dev scenario is left at the seed. The dev DB still holds the ACTIVE B-24187 session (`npm run db:reset` clears it).
- The Step 22 boundary values are tested twice: the server's evaluation in bolt 007 (`STEP-22-tolerance-tests.txt`), and the UI's rendering of the server's answer here.
