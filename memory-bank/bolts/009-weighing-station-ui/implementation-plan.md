---
stage: plan
bolt: 009-weighing-station-ui
created: 2026-11-10T13:00:00Z
---

## Implementation Plan: weighing-station-ui (bolt 009)

### Objective

Replace the Weigh placeholder with the real V2 display, and add the training simulation panel. Workbook Steps 20-22 (UI side).

- **Story 003 - Weigh screen live readout:**
  - the recipe rail, the component header and the scale badge;
  - the 52 px readout and the Still to weigh / Target tiles;
  - the bar with tolerance band and target line, the caption, and the status line;
  - the SCALE OFFLINE state.
  - It is driven by polling `GET /api/station/sessions/{id}/live` about 10 times a second. Every number, zone and verdict comes from the server; the client only converts mg to g or kg for display.
- **Story 007 - training simulation panel:** a clearly separate "TRAINING SIMULATION" region outside the device frame, which drives the `/api/_sim` controls:
  - dispense, overshoot, set weight, remove;
  - scan injection;
  - the five fault toggles;
  - reset.

### Deliverables

**API client**

- `client/src/api/station.ts` - add `getSession(id)` (`GET /api/station/sessions/{id}`), `getLive(id)` (`GET …/live`) and `getRecipe(batchId)` (`GET /api/station/batches/{id}/recipe`, for the swatch colours only).
- `client/src/api/sim.ts` - the training controls (`/api/_sim/...`). Only the panel may import it.
- `client/src/api/types.ts` - `LiveView`, `Evaluation`, the recipe line, the fault states.

**Formatting**

- `client/src/format.ts` - `formatMg(mg, uom)`:
  - g with 1 decimal, kg with 3 decimals, integer arithmetic (no floating-point drift), a true minus sign for negatives (e.g. "−214.0");
  - `parseToMg(text, uom)` for the panel's weight inputs.

**Weigh screen (story 003)**

- `client/src/hooks/useLiveWeight.ts` - sequential polling (the next request starts 100 ms after the previous one settles; never two at once), stops on unmount. It reports the latest live view or the failure.
- `client/src/views/weigh/WeighView.tsx` - V2 layout: rail + stage. When the live view's `activeSeq` differs from the session's, it re-reads the session, so the header, the badge and the polled scale follow progression (bolt 010 confirm).
- `client/src/views/weigh/RecipeRail.tsx`:
  - head: "Recipe · Teal 4C", "B-24187", "n of 5 components weighed";
  - rows: swatch, name, "{code} · {scale}", target, state.
- `client/src/views/weigh/ComponentHeader.tsx`:
  - name, and "DYE-4471 · LOT … · CONTAINER C-12 · TARE 214.0 g";
  - scale badge "Scale selected · 3 kg precision · automatic".
- `client/src/views/weigh/Readout.tsx` - the three tiles. The live cell is coloured by the server zone; it shows "SCALE OFFLINE" when the scale is down.
- `client/src/views/weigh/ToleranceBar.tsx`:
  - fill, tolerance band and target line, positioned from `fillMg`, `minMg`, `maxMg`, `targetMg` and `barMaxMg` (server values);
  - caption "0 … TOLERANCE ±0.5 g (93.5 – 94.5) … 125.3 g".
- `client/src/views/weigh/StatusLine.tsx` - status text by server zone and `blockedBy`.
- `client/src/views/weigh/ActionKeys.tsx` - the key row as in the prototype; see decision 3.
- `client/src/styles/hmi.css` - rail, header, badge, readout, bar, status line and key-row rules from the prototype's visual values.

**Training panel (story 007), in `client/src/features/simulation/`**

- `SimulationPanel.tsx` - "TRAINING SIMULATION", outside the device frame. Hide/show is remembered in this browser (`localStorage`). It is left out of the build with `VITE_TRAINING_PANEL=false`.
- Controls, all aimed at the active component's scale:
  - **Simulate dispense** - lands at the target.
  - **Simulate overshoot** - uses the component's target and tolerance.
  - **Set weight** - takes a value in the scale's unit, e.g. 93.4.
  - **Remove** - takes a value in the scale's unit.
- **Scan:** `POST /api/_sim/scanner/scan` with the code. The keystrokes it returns are typed into the page as wedge keydown events + Enter, so the HMI receives them exactly as from a real scanner.
- **Fault toggles:** scale 3 kg, scale 32 kg, scanner, printer, OrgaTEX. The initial state is read from the `GET …/fault` endpoints.
- **Reset scenario:** `POST /api/_sim/reset`, then the toggles are re-read.
- **Feedback:** the panel shows the last action's result or error inside the panel, never in the HMI.

**Strings, checks, evidence**

- `client/src/i18n/en.ts` - the new strings.
- `client/src/architecture.test.ts` - `/_sim` only in `api/sim.ts`; `api/sim` imported only by `features/simulation/`; no zone or tolerance arithmetic in the UI (no `minMg`/`maxMg` comparisons outside the bar's positioning).
- **Evidence:** `STEP-20-weigh-screen.png`, `STEP-21-scale-api.png`, `STEP-22-tolerance-ui.png` and `STEP-21-scale-switch.png`; see decision 1 for the last two.

### Dependencies

- **Bolt 007** - `GET /api/station/sessions/{id}`, `GET …/live` (zone, remaining, bar max, fill, band, surplus, canConfirm, blockedBy; the offline state per ADR-001).
- **Bolt 006** - `GET /api/station/batches/{id}/recipe` (colour per component).
- **Bolts 004/005 dummies** - the `/api/_sim` controls.
- **Bolt 008** - frame, strip, API client, strings, scanner hook.
- **Libraries:** none new.

### Technical Approach

- The UI renders the server's `evaluation` as-is. Positions on the bar are the only arithmetic: value ÷ `barMaxMg` as a percentage.
- Polling never overlaps; a slow answer just delays the next poll (story edge case).
- Session refresh is driven by `activeSeq` from the live view, so no extra polling is needed.

### Decisions to Approve

1. **The Yellow RGB and Sodium Sulphate screenshots need components confirmed first.**
   - **The problem:** Workbook Step 21 asks for the switch from Yellow RGB (3 kg) to Sodium Sulphate (32 kg), and Step 22 asks for Yellow RGB at 93.4-94.6 g. A new session starts at Blue RSPL, and the Confirm action arrives in bolt 010 (server) and bolt 011 (UI).
   - **My proposal:**
     - Capture `STEP-20-weigh-screen.png` and `STEP-21-scale-api.png` now, on Blue RSPL.
     - Prove the Yellow RGB and Sodium Sulphate states in this bolt with RTL tests.
     - Capture `STEP-21-scale-switch.png` and `STEP-22-tolerance-ui.png` after bolt 011, through real confirms.
   - **The alternative:** move the dev session forward for these two screenshots by marking components confirmed in the database, the way the server tests do, and say so in the evidence.
2. **Swatch colours come from the station recipe.** The session view has no colour (ADR-003 snapshot), so V2 reads `GET /api/station/batches/{id}/recipe` once, for colours only. If that fails, swatches are neutral grey and nothing else changes.
3. **The action keys are shown but have no actions until bolt 011.**
   - OK · Confirm (F1) is enabled exactly when the server says `canConfirm`, as AC5 requires, but pressing it does nothing yet.
   - Re-tare, Quit and Supervisor override are drawn and disabled.
   - The status line keeps the prototype wording "WITHIN TOLERANCE — PRESS OK TO CONFIRM".
   - A "Back to queue" link stays in the panel area (training), so the trainer can leave V2 until Quit exists. *Alternative:* show every key disabled until bolt 011.
4. **Status line text, by server zone:**
   - UNDER / NEAR: "DISPENSE — 34.0 g REMAINING".
   - OK: "WITHIN TOLERANCE — PRESS OK TO CONFIRM".
   - OVER: "OVER TOLERANCE — SURPLUS +2.4 g".
   - Scale offline: "SCALE OFFLINE".
   - New wording, not in the prototype:
     - out-of-range readings (negative or over capacity): "READING OUT OF RANGE";
     - a missing container: "NO CONTAINER ASSIGNED".
5. **Done rows in the rail show "✓ CONFIRMED".** The prototype shows the weighed value, which the session view doesn't carry yet (bolt 010). Active rows show "WEIGHING" and pending rows "PENDING". Rail rows can't be selected (strict sequence), unlike the prototype's clickable rows.
6. **Dispense lands exactly at the target.** The dummy needs a landing weight; the target is the natural choice, and "Set weight" covers any other value.
7. **Panel placement:** below the device frame, full width, with an amber dashed border and the "TRAINING SIMULATION" heading. "Hide" collapses it to one small button. It lives in `client/src/features/simulation/`, outside the HMI folders.
8. **Fault toggles cover "offline" only.** That is one switch for each of the five devices, as the story lists. The scale "stale" fault stays available through the API, but isn't in the panel.

### Acceptance Criteria

Story 003:

- [ ] V2 shows the rail, header, scale badge and tiles as in the prototype, from the session view
- [ ] The readout, bar, target line, band and status line follow the dummy scale at about 10 Hz (≤ 200 ms lag), coloured by the server's zone
- [ ] Yellow RGB at 60.0 g: "Still to weigh 34.0 g", "DISPENSE — 34.0 g REMAINING", caption "0 … TOLERANCE ±0.5 g (93.5 – 94.5) … 125.3 g"
- [ ] Sodium Sulphate: badge "32 kg floor", kg with 3 decimals, polling switches to scale-32kg
- [ ] Scale offline: "SCALE OFFLINE", Confirm disabled; on recovery the weight returns with the component intact
- [ ] No weight generated client-side; no zone or tolerance rule in the UI
- [ ] Edge cases: a negative reading shown as "−214.0 g" with Confirm disabled; a slow response delays the next poll, never piles up

Story 007:

- [ ] The panel is outside the device frame, labelled "TRAINING SIMULATION", hideable (remembered per browser)
- [ ] Dispense and overshoot call `/api/_sim` for the active scale, and the readout follows
- [ ] Set weight 93.4 g → the scale reads exactly that
- [ ] Scan types the code into the page as wedge keystrokes + Enter
- [ ] The five fault toggles apply the fault, and the strip reflects it
- [ ] Reset scenario returns the training scenario to the seed
- [ ] No HMI component calls `/api/_sim` (architecture test)
- [ ] Edge case: dispense, overshoot, set and remove are disabled with no active component

### Test Plan (Test stage)

- **RTL:**
  - each zone's colours and text; offline and recovery; negative reading;
  - kg formatting; the Yellow RGB 60 g and Workbook Step 22 values (from fixtures);
  - the Sodium Sulphate switch (session re-read when `activeSeq` changes);
  - the rail states.
- **Hook test:** `useLiveWeight` with fake timers - 100 ms cadence, no overlap, stops on unmount.
- **Panel test:** every control hits the right endpoint and body; hide is remembered; disabled without a component; scan typed as keystrokes; reset re-reads the faults.
- **Unit tests:** `formatMg` / `parseToMg`.
- **Architecture test:** as above.
- **Live check:** against `npm run dev`, plus the evidence agreed in decision 1.
