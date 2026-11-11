---
stage: implement
bolt: 009-weighing-station-ui
created: 2026-11-10T13:25:30Z
---

## Implementation Walkthrough: weighing-station-ui (bolt 009)

### Summary

The Weigh placeholder is replaced by the real V2 "Weigh component" screen (Workbook Steps 20-22, UI side), and the training simulation panel drives the dummy devices from the browser.

- **V2:**
  - the recipe rail;
  - the active component's header with its scale badge;
  - the live readout (weighed now, still to weigh, target);
  - the tolerance bar and the status line;
  - the action keys.

  The readout is polled at about 10 Hz from `GET /api/station/sessions/{id}/live`. Zone, limits and blocking reason all come from the server.
- **Training panel:**
  - simulate dispense or overshoot;
  - set or remove a weight;
  - inject a scan;
  - toggle a fault on each of the five devices;
  - reset the scenario;
  - go back to the queue.

  It sits outside the device frame and is the only client code that calls `/api/_sim`.

### Structure Overview

- `api/station.ts` gains session, live and recipe reads.
- `api/sim.ts` is new and holds the training controls only.
- `hooks/useLiveWeight.ts` polls the live evaluation.
- `views/weigh/` holds the V2 components.
- `features/simulation/` holds the training panel.
- `App.tsx` renders the frame, then the panel (lazy, and left out of the build when `VITE_TRAINING_PANEL=false`), then the operator picker.

### Completed Work

**API client**

- [x] `client/src/api/types.ts`: `WeightZone`, `BlockedBy`, `Evaluation`, `LiveView`, `RecipeLine`, `StationRecipe`, `SimDevice`, `SimFaults`
- [x] `client/src/api/station.ts`: `getSession`, `getLive`, `getRecipe`, with ids URL-encoded
- [x] `client/src/api/sim.ts`: dispense, overshoot, set weight, remove, scan (returns the wedge keystrokes), reset, the fault switches of the five devices and reading their state

**Formatting and strings**

- [x] `client/src/format.ts`:
  - `formatMg` / `formatWeight`: g with 1 decimal, kg with 3, a true minus sign;
  - `parseToMg`: converts what the trainer types; returns null for bad input or too many decimals.
- [x] `client/src/i18n/en.ts`: every V2 string (labels, status texts, component states, key labels) and every panel string; the placeholder strings are removed.

**Weigh screen (story 003)**

- [x] `client/src/hooks/useLiveWeight.ts`: sequential polling every 100 ms (a request never starts before the previous one has settled); returns the latest answer or the error code
- [x] `client/src/views/weigh/RecipeRail.tsx`: the shade, the batch and "n of 5 components weighed"; each row shows a swatch, name, code, scale, target and state; rows are not selectable
- [x] `client/src/views/weigh/ComponentHeader.tsx`: the name, then code · lot · container · tare (in the scale's unit), and the "SCALE SELECTED … automatic" badge
- [x] `client/src/views/weigh/LiveDisplay.tsx`:
  - the three readout cells;
  - the bar, with the tolerance band and the target line placed from the server's `minMg` / `maxMg`;
  - the tolerance caption;
  - the status line, chosen from the server's zone and `blockedBy` (dispense, within, over, offline, out of range, no container, live read failed).
- [x] `client/src/views/weigh/ActionKeys.tsx`: OK · Confirm F1 is enabled only when the server says `canConfirm` (it has no action yet); Re-tare, Quit and Supervisor override are drawn disabled
- [x] `client/src/views/weigh/WeighView.tsx`: loads the session and the recipe (for the swatch colours, grey if the recipe read fails), polls live, and re-reads the session when the active component changes
- [x] `client/src/views/WeighPlaceholder.tsx`: deleted

**Training panel (story 007)**

- [x] `client/src/features/simulation/SimulationPanel.tsx`:
  - a "TRAINING SIMULATION" section with an amber dashed border;
  - it shows the active component, its scale and its target;
  - the dispense and overshoot buttons;
  - the set-weight and remove inputs (in the active scale's unit);
  - scan injection: the server's keystrokes are typed into the page, so the V1 scanner hook receives them;
  - the five fault toggles (`aria-pressed`, state read from the server and re-read after reset);
  - Reset scenario, Back to queue, Hide / Show (remembered in this browser);
  - a done or failed message after each action.
- [x] `client/src/vite-env.d.ts`: types `VITE_TRAINING_PANEL`
- [x] `client/src/App.tsx`: the panel is lazy-loaded after the frame; `WeighView` and the panel's Back to queue are wired in
- [x] `client/src/styles/hmi.css`:
  - the V2 rules: stage, rail, header, scale badge, readout, bar, band, target line, status line, keys;
  - the panel rules;
  - the placeholder rules are removed;
  - `.device` no longer stretches to the full viewport, so the panel shows below the frame.

**Checks**

- [x] `client/src/architecture.test.ts`:
  - `/_sim` appears only in `api/sim.ts`;
  - only `features/simulation` imports `api/sim`;
  - the UI holds no tolerance or zone rule;
  - the existing scenario-data and literal-text checks are tightened so that comments and `=> Promise<` no longer match.
- [x] `client/src/App.test.tsx`: V2 shows the component heading and the crumb; the panel's Back to queue returns to V1; the panel sits outside `.device`

### Key Decisions

- Plan decisions 1-8 are applied as approved.
- **The UI decides nothing:**
  - the band, target line and status text are placed and chosen only from server values;
  - "STILL TO WEIGH" is the server's remaining value, floored at 0 for display;
  - an architecture test fails if the client adds a tolerance or zone rule.
- **Polling never piles up:** the next live request starts 100 ms after the previous one settled. A failed poll shows "LIVE READ FAILED" and polling keeps going.
- **Panel actions act on the active component's scale:** they target its `scaleId`, so after the switch to Sodium Sulphate (bolt 011) they move to scale-32kg with no change.

### Deviations from Plan

1. **Panel strings stay in a training-off build.** With `VITE_TRAINING_PANEL=false`, the built files contain no `/_sim` calls and no panel component. The panel's strings remain, because `en.ts` is one shared module. They are inert text that nothing renders.
2. **The architecture test regexes are tightened** (comments and arrow-function return types gave false positives). This wasn't in the plan; the rules themselves are unchanged.

### Dependencies Added

- None.

### Developer Notes

- **Live check against `npm run dev`** (built-in browser, after `/_sim/reset`):
  - selecting B-24187 shows V2 with Remazol Brill. Blue RSPL WEIGHING, the 3 kg precision badge, target 1240.0 g, "TOLERANCE ±6.0 g (1234.0 - 1246.0)" and "DISPENSE - 1240.0 g REMAINING";
  - Set weight 1245.0 g → "WITHIN TOLERANCE - PRESS OK TO CONFIRM", Confirm enabled;
  - Simulate overshoot → 1268.8 g, "OVER TOLERANCE - SURPLUS +28.8 g", Confirm disabled;
  - Simulate dispense → within tolerance again;
  - the Scale 3 kg fault → "SCALE OFFLINE" in the readout and the status line, Confirm disabled, toggle pressed;
  - Reset scenario → all toggles released, "DISPENSE - 1240.0 g REMAINING";
  - Hide → stored, Show button left; Back to queue → V1.
- **Training-off build:** `VITE_TRAINING_PANEL=false vite build` gives a bundle with no `_sim` reference; the default build has the panel chunk.
- **Results:** `npm run check` passes (format, lint, typecheck, 519 server tests, 87 client tests). The detailed RTL tests (zones, offline, kg, Yellow RGB 60 g, the Sodium Sulphate switch, the polling hook, every panel control) and the STEP-20 / STEP-21-scale-api evidence come in the Test stage.
