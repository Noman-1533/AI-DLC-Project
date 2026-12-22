---
stage: plan
bolt: 013-weighing-station-ui
created: 2026-12-22T17:13:13Z
---

## Implementation Plan: weighing-station-ui (bolt 013)

### Objective

Story 006/005, the Weigh screen side of Workbook Step 24:
- an unmistakable **over-tolerance warning**: red readout and bar, the status line, and a **surplus panel** with the surplus and the recovery options;
- the **supervisor override dialog**: supervisor, masked PIN, mandatory reason; "OVERRIDE REQUESTED — AWAITING SUPERVISOR" while it is open.

All of it follows **ADR-005** (block and recover, no recalculation) and bolt 012's API. The prototype's hard-coded recalculation table is **not** reproduced (ui-analysis DV, story 005).

### Deliverables

**API client** (`client/src/api/`)
- `station.ts`: `getSupervisors()`, `requestOverride(sessionId, seq)`, `cancelOverride(sessionId, seq)`, `override(sessionId, seq, { supervisorId, pin, reason })`.
- `types.ts`:
  - the evaluation gains `surplusPctTenths`, `recoveryActions` and `overrideAvailable`;
  - `overrideRequest` on the live view and on session components;
  - the component `result`;
  - the record's `supervisor` and `overrideReason`;
  - `Supervisor`, the override request result.

**Weigh screen** (`client/src/views/weigh/`)
- `SurplusPanel.tsx` (new): shown only while the server's zone is OVER.
  - Heading: "Surplus +2.4 g (+2.6%) — over tolerance".
  - Under it, the recovery options the server lists, as text: "Remove material until the weight is back in the band, then OK (F1)", "Re-tare (F2) and weigh again", "Quit (F4)", "Supervisor override".
  - It hides as soon as the zone is no longer OVER.
- `OverrideDialog.tsx` (new):
  - **Supervisor:** a picker filled from `GET /api/station/supervisors`, default preselected; just the name when there is only one.
  - **PIN:** `type="password"`, `inputMode="numeric"`, `autoComplete="off"`.
  - **Reason:** required, at most 200 characters, with a counter.
  - **Buttons:** "Confirm override" and "Cancel"; Escape cancels.
  - **Client checks before sending:** reason not empty, PIN 4-12 digits. The server checks again.
- `ActionKeys.tsx`: the **Supervisor override** key is enabled only when the server says `overrideAvailable` and nothing is in flight. Otherwise it stays disabled (AC3).
- `LiveDisplay.tsx`: while the server reports an override request, the status line reads **"OVERRIDE REQUESTED — AWAITING SUPERVISOR"** in place of the zone text.
- `WeighView.tsx`:
  - **Override key:** `requestOverride` (the server records the request, so every screen shows the status), then the dialog opens. If the request is refused (e.g. back in the band), the message line says so.
  - **Cancel or Escape:** `cancelOverride`, then the dialog closes.
  - **Submit:** `override`, with the answers below.
  - **While the dialog is open:** F1/F2/F4 and scans are ignored (as with the Quit dialog).
  - **Edge case:** if the live view shows the weight back within tolerance while the dialog is open, the dialog closes with "Weight now within tolerance — confirm normally".

  | Submit answer | Result |
  |---|---|
  | `201` | Like a confirm: the session moves on; message "{name} confirmed as OVERRIDDEN: 96.4 g" |
  | `403` | "Invalid supervisor PIN"; the PIN field is cleared and focused, the reason is kept |
  | `409 OVERRIDE_NOT_APPLICABLE` | The dialog closes with "Weight now within tolerance — confirm normally" |
  | `400` / `409` / `422` / `503` | The matching message, shown in the dialog |
- `RecipeRail.tsx`: an overridden row shows **"✓ 96.4 · OVR"** (decision 4).

**Styles and texts**
- `styles/hmi.css`: the prototype's `.surplus` block (red border and tint, red heading); a recovery list instead of the table; dialog fields.
- `i18n/en.ts`: the panel, dialog and message texts.

**Tests**: RTL and API client tests (see the Test Plan below).

### Dependencies

- **Bolt 012's API:**
  - the live evaluation's `surplusMg`, `surplusPctTenths`, `recoveryActions`, `overrideAvailable` and `overrideRequest`;
  - `GET /api/station/supervisors`;
  - `POST …/override-request` and `…/override-request/cancel`;
  - `POST …/override`.
- **Bolt 011's Weigh screen:** keys, lock, message line, dialog style and F-keys.
- **No new libraries.**

### Technical Approach

- **The server decides everything.** The panel shows only when the server's zone is OVER; the override key follows `overrideAvailable`; the numbers are the server's `surplusMg` and `surplusPctTenths`. The UI only formats them (mg → g/kg; 26 → "2.6").
- **The PIN lives only in the dialog's local state.** It is cleared on close, on a `403` and after submit. It is never put in a URL, storage, a log, an error message or the App state. No `console` call anywhere in the client touches it, and a test checks `console` during a full override.
- **The override uses the same lock** as confirm, re-tare and quit (bolt 011), so it can't be sent twice.
- **A request refused** (`409`, `422`, `503`) shows the bolt 011 message for that code, and no dialog opens.

### Decisions to Approve

1. **The surplus panel lists the recovery options as plain text** ("Remove material…, then OK (F1)", "Re-tare (F2)…", "Quit (F4)", "Supervisor override"), in place of the prototype's recalculation table and its "Proposal: recalculate…" line. The options are not separate buttons: the keys below already are those actions (F1, F2, F4, Supervisor override), so a second set would be confusing on a touch screen.
2. **The Supervisor override key is shown but disabled when no override applies** (within tolerance, offline, wrong dyestuff, no container, out of range), as the other keys are. Hiding it would move the key row around.
3. **Touching Supervisor override first asks the server to record the request**, then opens the dialog. The status "OVERRIDE REQUESTED — AWAITING SUPERVISOR" comes from the server's `overrideRequest`, so it shows on every screen; the prototype only changed the local text. Cancel withdraws it.
4. **An overridden component is marked on the rail as "✓ 96.4 · OVR"**, in the warning colour, so an exception stays visible for the rest of the batch. The story doesn't ask for it, but it is the only place an override would show after the flow advances.
5. **A wrong PIN keeps the dialog open:** "Invalid supervisor PIN", PIN cleared and focused, reason kept. Any other refusal closes the dialog only when the override no longer applies.
6. **`STEP-24-overshoot-ui.png`** will be one composite of three moments, captured like bolt 011's evidence (built server and client on the test database):
   - Yellow RGB at 96.4 g with the surplus panel;
   - the dialog open, with "OVERRIDE REQUESTED — AWAITING SUPERVISOR";
   - the rail after the override.

### Acceptance Criteria

Story 006/005:
- [ ] At 96.4 g: red readout and bar, status "OVER TOLERANCE — SURPLUS +2.4 g", panel "Surplus +2.4 g (+2.6%) — over tolerance" with the four recovery options, Confirm disabled.
- [ ] Material removed into the band: the panel hides and Confirm is enabled again.
- [ ] Within tolerance: Supervisor override is not offered (disabled).
- [ ] Out of tolerance, Supervisor override touched: a dialog asks for the supervisor PIN (masked) and a mandatory reason; while it is open, the status shows "OVERRIDE REQUESTED — AWAITING SUPERVISOR".
- [ ] Wrong PIN: "Invalid supervisor PIN", no record, the PIN field is cleared.
- [ ] Correct PIN and reason: confirmed as OVERRIDDEN, and the flow advances.
- [ ] The PIN is never stored (state cleared on close) or logged.
- [ ] Edge case: the weight returns to the band while the dialog is open → it closes with "Weight now within tolerance — confirm normally".

Bolt:
- [ ] A simulated overshoot shows the panel; removal hides it; an override confirms as OVERRIDDEN.
- [ ] `npm run check` is green.

### Test Plan (Test stage)

- **RTL:**
  - the over state (status, red zone, panel text and options, Confirm disabled, override enabled);
  - the panel hiding on recovery;
  - override disabled in the band, offline, with a wrong dyestuff;
  - request then dialog; the status from `overrideRequest`;
  - dialog validation (empty reason, bad PIN), so nothing is sent;
  - `403` clears the PIN and keeps the reason;
  - `201` advances with "OVR" on the rail;
  - `409` closes with the "within tolerance" message; the live view back in band closes it too;
  - Cancel and Escape call cancel and clear the PIN (re-opening shows an empty PIN field);
  - F-keys and scans ignored while open;
  - `console` spied during an override, never containing the PIN.
- **API client tests** for the four new calls.
- **Evidence:** `STEP-24-overshoot-ui.png` (decision 6).
