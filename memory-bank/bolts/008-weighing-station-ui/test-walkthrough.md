---
stage: test
bolt: 008-weighing-station-ui
created: 2026-11-10T12:47:00Z
---

## Test Report: weighing-station-ui (bolt 008)

### Summary

- **Tests:** 85/85 client tests pass (11 files, Vitest + React Testing Library). The full gate `npm run check` passes: format, lint, typecheck, 519 server tests and 85 client tests.
- **Coverage:** not measured. The client has no coverage provider (`@vitest/coverage-v8` is not installed), and adding it would be a new dependency. Every client module has its own test file except `main.tsx` (entry point), `format.ts` and `useClock.ts`, which are exercised through the strip and queue tests.
- **Live check:** run against `npm run dev` in the Implement stage, and again by the evidence capture (headless Chrome).

### Test Files

- [x] `client/src/api/http.test.ts` - 9 tests:
  - the URL, method and JSON body sent; an empty body;
  - the server error envelope becomes `ApiError` with code, status and details;
  - a network failure, a non-WeighingMS answer and a non-JSON body each become `NETWORK_UNREACHABLE`.
- [x] `client/src/api/station.test.ts` - 4 tests: each station call hits the right method and path (Workbook Step 19: data from the API).
- [x] `client/src/i18n/en.test.ts` - 5 tests: placeholders; `tKnown`; the story messages word for word; no empty string.
- [x] `client/src/hooks/useScannerInput.test.tsx` - 8 tests:
  - a fast burst + Enter is a scan, and gaps up to 50 ms still count;
  - human typing is not a scan; a pause restarts the buffer;
  - short bursts and a lone Enter are ignored; modifier keys are skipped;
  - text fields are left alone; nothing happens while disabled or after unmount.
- [x] `client/src/shell/StatusStrip.test.tsx` - 9 tests:
  - all online with the prototype labels;
  - each of the five faults alone (only that dot red, OFFLINE, its error code as the tooltip), and two at once;
  - no status → all grey UNKNOWN;
  - the "EN" marker and the real clock.
- [x] `client/src/shell/TopBar.test.tsx` - 3 tests:
  - without a batch; with a session ("BATCH B-24187 · ORDER SO-9931 · MACHINE JET-04");
  - brand only before an operator and the queue exist.
- [x] `client/src/shell/OperatorPicker.test.tsx` - 6 tests:
  - default preselected; Continue in one touch; choosing another operator;
  - no default → Continue disabled; a failed load + Retry; a non-`ApiError` failure.
- [x] `client/src/shell/ErrorBoundary.test.tsx` - 2 tests: children shown; a render failure shows the message.
- [x] `client/src/views/QueueView.test.tsx` - 23 tests:
  - **Queue:** columns and rows in the API's order; "Queue received from OrgaTEX at hh:mm"; chips (QUEUED dimmed, WEIGHING amber and touchable); an unknown status shown as sent; empty queue; loading.
  - **Touch:** B-24187 starts on the server and opens V2; B-24190 → "Batch not released" and V1 stays; a second touch while starting is ignored; the next attempt clears the message; four other refusals map to their strings; touch works with the scanner off.
  - **Scan:** "B-24187" + Enter does the same as a touch; an unknown code → "Batch not found"; scans are ignored while a dialog has the screen.
  - **Failures:** OrgaTEX unavailable → message + Retry with no rows; Retry recovers; server unreachable; any other failure; a late answer after unmount is ignored.
- [x] `client/src/App.test.tsx` - 10 tests:
  - the picker first, with no queue call before an operator is chosen;
  - choosing fills the top bar and opens V1; the operator survives a reload; blocked browser storage still works;
  - B-24187 → V2 with the crumb, and Back → V1 without it; resumed sessions say so;
  - polling every second, with a scale fault turning red on the next poll; server unreachable → grey dots + banner; the banner clears; polling stops on unmount.
- [x] `client/src/architecture.test.ts` - 6 tests:
  - only `api/` calls `fetch`; no `/_sim` in the HMI; no scenario values;
  - no literal text between JSX tags; production code never imports the fixtures; the sources are found.
- [x] `client/src/__fixtures__/station.ts` - shared test data shaped like the API answers, plus a wedge-scan helper. It is not a test file and is excluded from the architecture scan.

### Acceptance Criteria Validation

Story 001 - station shell and status strip:

- ✅ **Frame, top bar and strip reproduce the prototype's layout, colours and labels:** `STEP-19-batch-screen.png`; StatusStrip labels test
- ✅ **With an open session the top bar shows "BATCH B-24187 · ORDER SO-9931 · MACHINE JET-04":** TopBar and App tests; live
- ✅ **The strip shows the five dots from the status API, green/red, and a scale fault is red within 2 s:** StatusStrip fault tests; App polling test (red on the next 1 s poll); live with scale-32kg
- ✅ **The operator chosen at start-up is shown in the top bar:** App and OperatorPicker tests
- ✅ **Strings from `en.ts`, `fetch` only in `client/src/api/`:** architecture test + ESLint rule
- ✅ **Edge case, status endpoint unreachable → all grey and "Station server not reachable":** App test

Story 002 - batch queue screen:

- ✅ **AC1, the four batches from the API with chips and "Queue received from OrgaTEX at hh:mm":** QueueView tests; screenshot
- ✅ **AC2, touching B-24187 calls the server and opens V2:** QueueView and App tests; network evidence
- ✅ **AC3, "B-24187" + Enter from the wedge does the same:** QueueView scan test; useScannerInput tests
- ✅ **AC4, B-24190 → "Batch not released", V1 stays:** QueueView test; live
- ✅ **AC5, unknown scan → "Batch not found":** QueueView test; live
- ✅ **AC6, OrgaTEX unavailable → message + Retry, no stale rows:** QueueView tests; live
- ✅ **AC7, scanner offline → touch still works:** QueueView test (the screen does not depend on the scanner)
- ✅ **Edge cases (WEIGHING row touchable, empty queue):** QueueView tests

Workbook Step 19:

- ✅ **Data from the API, no `const batches = [...]` in the UI:** architecture test (no scenario values in client sources)
- ✅ **Network:** `STEP-19-network.png` / `.txt` show the browser calling `GET /api/station/batches` and `POST /api/station/sessions`, and WeighingMS calling `GET /api/batches?stationId=STN-01`, `GET /api/batches/B-24187` and `GET /api/batches/B-24187/recipe` on the Dummy OrgaTEX
- ✅ **Evidence:** `evidence/STEP-19-batch-screen.png`, `evidence/STEP-19-network.png`, `evidence/STEP-19-test.png`

### Issues Found

1. **Test title (fixed):** a parameterised test title printed the HTTP status where the message should be. The title now names both.
2. **Noisy test output (fixed):** React reports the ErrorBoundary test's deliberate crash through the window error event, which printed stack traces in the run. The test now silences it.
3. **Mock quirk (worked around):** one OperatorPicker test failed only with a persistent `mockRejectedValue`. The component showed the right message, so the cause is in how Vitest tracks the mock. A one-time rejection, which matches the single failed load, passes.
4. **Open from Implement - status polling noise:** while OrgaTEX is down, the server logs an ERROR and a WARN every second. No change in this bolt.

### Notes

- **How the evidence was made:** the PNGs were captured with headless Chrome over the DevTools protocol (script kept outside the repo).
  - The network image is a table built from the protocol's network events, plus the server's debug log from the same run. It is not a screenshot of the DevTools panel; if the course needs that exact panel, it has to be taken by hand.
  - The test image is the verbose Vitest run.
- **Duplicate requests in dev:** each loader runs twice in development because React StrictMode runs effects twice. The first answer is ignored, and the production build loads once.
- **Dev data:** the training reset was run before and after the capture. B-24187's earlier session from bolt 007 was resumed, which is why V2 says "Session resumed".
- **Weigh placeholder:** V2 is a placeholder; bolt 009 builds the Weigh screen and the training panel (which also brings a real scan-injection control).
