---
stage: plan
bolt: 008-weighing-station-ui
created: 2026-11-10T12:30:00Z
---

## Implementation Plan: weighing-station-ui (bolt 008)

### Objective

Replace the placeholder client with the station HMI frame and the first screen, V1 "Select batch" (Workbook Step 19). Everything shown comes from the WeighingMS station API built in bolts 006 and 007; the client holds no scenario data and decides no business rule.

- **Story 001 - station shell and status strip:** the always-dark device frame, the top bar (brand, station, batch crumb, operator chip), the operator picker at start-up, and the status strip with five live device dots and a real clock.
- **Story 002 - batch queue screen:** the queue table from `GET /api/station/batches`, selection by touch or by scanner wedge, the refusal and failure messages, and a placeholder Weigh view (V2 itself is bolt 009).

### Deliverables

**API client (`client/src/api/`, the only place that calls `fetch`)**

- `http.ts` - one JSON request helper; non-2xx answers become a typed `ApiError` carrying the server's `{error:{code,message,details}}`; a network failure becomes `ApiError` with code `NETWORK_UNREACHABLE`.
- `station.ts` - typed calls: `getQueue()` (`GET /api/station/batches`), `getOperators()` (`GET /api/station/operators`), `getStationStatus()` (`GET /api/station/status`), `startSession(batchId, operatorId)` (`POST /api/station/sessions`).
- `types.ts` - response types mirroring the server DTOs (queue, operator, status, session view).

**Strings**

- `client/src/i18n/en.ts` - the English resource file: every operator-facing string, with `{placeholders}`; a small `t(key, params)` helper. No i18n library.

**Shell (story 001)**

- `client/src/styles/hmi.css` - CSS tokens and rules re-created from the prototype's visual values (colours, fonts, spacing, `.device`, `.screen`, top bar, strip, queue table, tags), not its JavaScript (WB-20). The demo control bar (S0) and question pins (S4) are left out.
- `shell/StationShell.tsx` - device frame and screen grid (top bar, view, strip).
- `shell/TopBar.tsx` - brandmark with the station id, batch crumb "BATCH … · ORDER … · MACHINE …" only while a session is open, operator chip.
- `shell/OperatorPicker.tsx` - start-up dialog listing the operators from the API, the default preselected; the choice is kept for the browser session.
- `shell/StatusStrip.tsx` + `hooks/useStationStatus.ts` - polls station status every 1 s; five dots (SCALE 3 kg, SCALE 32 kg, SCANNER, PRINTER, ORGATEX) green online, red offline; grey "unknown" for all plus the banner "Station server not reachable" when the status call itself fails; the live clock at the right.
- `shell/ErrorBoundary.tsx` - a render failure shows a plain message instead of a blank screen.

**Queue screen (story 002)**

- `views/QueueView.tsx` - the scan prompt ("Scan a batch card to begin" / "Or touch a row below. Queue received from OrgaTEX at hh:mm."), the table (Batch, Order, Machine, Fabric / lot, Shade, Comp., Status) with status chips, and the states: loading, "OrgaTEX unavailable" + Retry (no rows shown), "No batches released for STN-01", and the refusal message line.
- `hooks/useScannerInput.ts` - the shared wedge listener: keystrokes arriving fast (each ≤ 50 ms after the previous) and ending in Enter form one scan; slow typing is ignored; disabled while a text field has focus.
- `views/WeighPlaceholder.tsx` - the V2 placeholder: the session's batch and active component, "Weigh screen arrives in bolt 009", and a way back to the queue.
- `App.tsx` - wires the operator, the current view (queue / weigh) and the open session.

**Checks**

- ESLint: `fetch` is a restricted global in `client/src/**` except `client/src/api/**`.
- `client/src/architecture.test.ts` - scans the client sources: no `fetch` outside `src/api/`, no `/api/_sim` in the HMI, no scenario values (batch ids, order numbers, dyestuff codes) in non-test sources.

**Evidence and docs**

- `evidence/STEP-19-batch-screen.png`, `evidence/STEP-19-network.png`, `evidence/STEP-19-test.png` (Test stage).
- `README.md` - the station UI and how to open it.

### Dependencies

- **Bolt 006** - `GET /api/station/batches` (queue with `isSelectable`, `receivedAt`, `stationId`).
- **Bolt 007** - `GET /api/station/operators`, `POST /api/station/sessions` (selection + session in one call), `GET /api/station/status`.
- **Libraries:** none new. React 18, Vitest, Testing Library and jsdom are already installed; `fireEvent` covers the interactions.

### Technical Approach

- The client is presentation only: zone, selectability and refusals all come from the server; the client maps error codes to English strings.
- Data flow per Workbook Step 19: the browser calls `GET /api/station/batches`; touching B-24187 calls `POST /api/station/sessions`, and the server makes `GET /api/batches`, `GET /api/batches/B-24187` and `GET /api/batches/B-24187/recipe` against OrgaTEX through the gateway (bolt 006, plan decision 1, now in `standards/api-conventions.md`).
- Views switch by React state, not a router library (only two views in this bolt).
- Polling uses one `setTimeout` loop per hook, cleared on unmount; no overlap of requests.

### Decisions to Approve

1. **Every selection goes to the server, including touching a QUEUED row.** The row is shown as not selectable (from `isSelectable`), but the touch still calls `POST /api/station/sessions`, and the screen shows the server's refusal: `BATCH_NOT_RELEASED` → "Batch not released", `BATCH_NOT_FOUND` → "Batch not found". So the touch and scan paths behave the same, and the client decides nothing.
2. **One call starts the batch.** The UI calls only `POST /api/station/sessions` (bolt 007, design decision 1). It does not call `POST /api/station/batches/{id}/select` separately.
3. **Clock in the strip, as in the prototype.** Story 001 AC1 lists the clock with the top bar, but the prototype draws it at the right end of the status strip, and the same AC asks for the prototype's layout. I'll follow the prototype.
4. **Strip labels.** Prototype wording, driven by the status API:
   - Scales: "SCALE 3 kg · READY" when online, "SCALE 3 kg · OFFLINE" when offline (same for 32 kg).
   - Others: "SCANNER", "PRINTER", "ORGATEX", with "· OFFLINE" when offline.
   - The prototype's amber ORGATEX dot and "LINKED 07:41" were design-question markers (S4), not product, so they are left out. The "EN" language marker stays.
5. **Operator choice lasts for the browser session.** The picker appears at start-up with the default operator preselected. The choice is kept in `sessionStorage`, so a page reload doesn't ask again but a new browser session does.
6. **Status chips:** WEIGHING amber (the prototype's "now" tag); RELEASED and QUEUED in the plain tag style; rows that can't be selected are dimmed. A WEIGHING row stays touchable (resume).
7. **Status polling every 1 s**, so a scale fault turns its dot red within 2 s (the server marks a scale offline when it reports offline, or when its reading is older than 2 s).
8. **Unmapped errors** (`BATCH_ALREADY_WEIGHED`, `ORGATEX_UNAVAILABLE` on selection, anything else) show their English string or a generic "Could not start batch {batchId}" with the code. Two new strings are added that the stories don't name: "Batch already weighed" and the generic one.

### Acceptance Criteria

Story 001:

- [ ] The device frame, top bar and status strip reproduce the prototype's layout, colours and labels
- [ ] With an open session, the top bar shows "BATCH B-24187 · ORDER SO-9931 · MACHINE JET-04" (from the session view)
- [ ] The strip shows the five dots from the status API, green/red, and a scale fault turns red within 2 s
- [ ] The operator chosen at start-up is shown in the top bar
- [ ] Every operator-facing string comes from `en.ts`; `fetch` only in `client/src/api/` (lint + test)
- [ ] Edge case: status endpoint unreachable → all dots grey "unknown" and "Station server not reachable"

Story 002:

- [ ] The table shows the four batches from the API with status chips and "Queue received from OrgaTEX at hh:mm"
- [ ] Touching B-24187 calls the server and opens V2 (placeholder)
- [ ] "B-24187" + Enter from the scanner wedge does the same
- [ ] Touching B-24190 shows "Batch not released" and stays on V1
- [ ] An unknown scanned code shows "Batch not found"
- [ ] OrgaTEX unavailable → "OrgaTEX unavailable" with Retry, no rows shown
- [ ] Scanner offline → touch selection still works
- [ ] Edge cases: a WEIGHING row is touchable (resume); an empty queue shows "No batches released for STN-01"

Workbook Step 19: no hard-coded batch list in the UI; the network trace shows the station calls and the server log shows `GET /api/batches`, `/api/batches/B-24187` and `/recipe`.

### Test Plan (Test stage)

- **RTL + Vitest, with a mocked API client:**
  - rows and chips; the blocked row; the scan path, including slow typing that is ignored;
  - the error states: OrgaTEX unavailable + Retry, empty queue, not found, not released, server unreachable;
  - each strip combination; the top bar with and without a batch; the operator picker.
- **Unit tests:** `useScannerInput` timing, `t()` placeholders, `ApiError` mapping in `http.ts`.
- **Architecture test** and the ESLint rule.
- **Live check** against `npm run dev` in the browser, plus the three Step 19 evidence files.
