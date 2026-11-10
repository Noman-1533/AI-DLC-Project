---
stage: implement
bolt: 008-weighing-station-ui
created: 2026-11-10T12:40:00Z
---

## Implementation Walkthrough: weighing-station-ui (bolt 008)

### Summary

The placeholder client is replaced by the station HMI frame and the V1 "Select batch" screen (Workbook Step 19).

- **Frame:** the always-dark device frame, the top bar (brand, station id, batch crumb, operator chip), the operator picker at start-up, and the status strip with five live device dots, the language marker and a real clock.
- **V1:** the batch queue comes from `GET /api/station/batches`. A touch or a wedge scan asks the server to start the batch; the server's answer opens the Weigh placeholder or shows its refusal.
- **Data:** everything comes through the typed API client in `client/src/api/`; no scenario data or business rule lives in the client.

### Structure Overview

- `api/` - the HTTP layer and the station calls.
- `i18n/` - the English strings.
- `hooks/` - station status polling, the clock, the wedge scanner.
- `shell/` - top bar, status strip, operator picker, error boundary.
- `views/` - the queue and the Weigh placeholder.
- `styles/` - the HMI stylesheet.
- `App.tsx` holds the operator, the station id and the open session, and switches between the two views by state.

### Completed Work

**API client**

- [x] `client/src/api/http.ts` - the only `fetch`; turns the server's error envelope into a typed `ApiError`, and a missing answer into `NETWORK_UNREACHABLE`
- [x] `client/src/api/station.ts` - queue, operators, station status, start session
- [x] `client/src/api/types.ts` - response types mirroring the server DTOs
- [x] `client/src/api/README.md` - what lives here and the rules

**Strings and formatting**

- [x] `client/src/i18n/en.ts` - every operator-facing string, with placeholders; `t()` and `tKnown()` (for keys built from server codes)
- [x] `client/src/format.ts` - station-local hh:mm and hh:mm:ss

**Shell (story 001)**

- [x] `client/src/styles/hmi.css` - tokens and rules re-created from the prototype's visual values (S1-S3, V1, keys ≥ 62 px)
- [x] `client/src/shell/TopBar.tsx` - brand, station id, batch crumb while a session is open, operator chip
- [x] `client/src/shell/StatusStrip.tsx` - five device dots (green, red, or grey when unknown), the "EN" marker, the clock
- [x] `client/src/shell/OperatorPicker.tsx` - start-up dialog fed by the operator API, default preselected, Retry on failure
- [x] `client/src/shell/ErrorBoundary.tsx` - a render failure shows a message instead of a blank screen
- [x] `client/src/hooks/useStationStatus.ts` - polls station status every second, one request at a time
- [x] `client/src/hooks/useClock.ts` - the real clock

**Queue screen (story 002)**

- [x] `client/src/views/QueueView.tsx` - scan prompt with "Queue received from OrgaTEX at hh:mm", the table and chips, loading, "OrgaTEX unavailable" + Retry with no rows, empty queue, refusal messages
- [x] `client/src/hooks/useScannerInput.ts` - the shared wedge listener (fast burst ending in Enter; text fields ignored)
- [x] `client/src/views/WeighPlaceholder.tsx` - V2 placeholder: batch, started or resumed, active component and its scale, back to the queue
- [x] `client/src/App.tsx`, `client/src/main.tsx` - wiring and the stylesheet

**Checks and docs**

- [x] `eslint.config.mjs` - `fetch` and `XMLHttpRequest` are restricted globals in the client outside `client/src/api/`
- [x] `client/src/architecture.test.ts` - no `fetch` outside `api/`, no `/_sim` in the HMI, no scenario values, no literal text between JSX tags
- [x] `client/src/App.test.tsx` - the shell renders the brand, the strip and the picker (the placeholder test is gone)
- [x] `README.md` - the station HMI, the API client and the strings file

### Key Decisions

- Plan decisions 1-8 applied as approved: every selection goes to the server; one start call; the clock in the strip; the strip labels; the operator kept for the browser session; the chip styles; 1 s polling; two extra messages.
- **Data loading:** loaders set state only from the async result or from the Retry handler, as the React hooks lint rule requires. A view that unmounts mid-request ignores the late answer.
- **A non-WeighingMS answer is "server unreachable":** a response without the error envelope (for example, the dev proxy answering while NestJS is down) is treated the same as a network failure.

### Deviations from Plan

1. **No caption under the device frame.** The prototype's "15" INDUSTRIAL TOUCH TERMINAL" caption describes the mock-up, not the product, so it is left out. The bezel, colours and layout are kept.
2. **No `StationShell.tsx`.** The frame is only a few lines, so it lives in `App.tsx`.
3. **The architecture test also checks for literal text in JSX,** as a guard for the strings rule. This wasn't in the plan.

### Dependencies Added

- None.

### Developer Notes

- **Live check against `npm run dev`** (built-in browser):
  - picker with R. Karim preselected → V1 with the four batches and "Queue received from OrgaTEX at 18:32";
  - touching B-24190 → "Batch not released"; scanning an unknown code → "Batch not found";
  - scanning B-24187 → V2 placeholder with "BATCH B-24187 · ORDER SO-9931 · MACHINE JET-04" in the top bar;
  - scale-32kg and OrgaTEX faults → both dots red, and V1 shows "OrgaTEX unavailable" + Retry with no rows; Retry after the fault cleared → rows back.
- **Server log for Workbook Step 19:** the selection made `GET /batches/B-24187` and `GET /batches/B-24187/recipe` on the Dummy OrgaTEX (the queue already comes from `GET /batches?stationId=STN-01`).
- **Scanner testing:** the browser tool types slower than a wedge scanner (more than 50 ms per key), so the live scan was simulated with dispatched key events. A real wedge, or the training panel's scan injection (bolt 009), gives the fast burst.
- **Finding for review - status polling noise:** while OrgaTEX is down, the 1 s status poll makes the server log an ERROR and a WARN every second (the OrgaTEX probe). This is behaviour from bolt 007, made visible by the UI's polling. A possible follow-up is to log only when a device changes state; nothing is changed here.
- **Dev database:** B-24187 resumes its earlier session (from the bolt 007 evidence run); `npm run db:reset` gives a fresh start.
- **Results:** `npm run check` passes (519 server tests, 6 client tests). Detailed RTL tests come in the Test stage.
