---
stage: implement
bolt: 017-weighing-station-ui
created: 2026-12-23T10:47:03Z
---

## Implementation Walkthrough: weighing-station-ui (bolt 017)

### Summary

- **The suite:** a Playwright end-to-end suite of 14 tests in `playwright/`. It runs the complete B-24187 batch and every Workbook Step 30 failure through the real UI, the built server and the dummies on `weighingms_test`.
- **`npm run test:e2e`:** builds client and server, then runs the suite. On the full run it passed 14/14 in 2.7 minutes.
- **Generated evidence:**
  - the HTML report goes to `evidence/STEP-29-playwright-report/`;
  - a reporter writes `evidence/STEP-30-failure-tests.md` from the run's own observations.
- **Product code:** none changed. No spec exposed a defect.

### Structure Overview

```text
package.json                         + "test:e2e"; typecheck also checks playwright/
playwright/
├── playwright.config.ts             Chrome channel, 1 worker, webServer on :3987 (weighingms_test), reporters
├── tsconfig.json                    typecheck + ESLint project for the folder
├── e2e-env.ts                       port, base URLs, the server's env; refuses any DB but weighingms_test
├── global-setup.ts                  prisma migrate deploy + db seed on weighingms_test (as Jest)
├── fixtures.ts                      reset per test, StationApi (setup/assertions), Station (UI driver), step30()
├── failure-matrix-reporter.ts       writes evidence/STEP-30-failure-tests.md from step30 annotations
├── happy-path.e2e.ts                Step 29 / AC1 (trace on, the video's source)
├── tolerance.e2e.ts                 AC2 band + Under/Over tolerance + Invalid weight
├── overshoot.e2e.ts                 AC3 surplus panel, recovery by removal, override → OVERRIDDEN
├── failures.e2e.ts                  AC4 / D-13: scale, scanner, OrgaTEX (queue, write-back), printer
└── retare-quit.e2e.ts               AC5: re-tare, quit and resume, incomplete batch
```

### Completed Work

- **Set-up:**
  - `@playwright/test` ^1.66.1 (dev), installed with `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1`. The tests run in the installed Google Chrome (decision 1).
  - Playwright's `webServer` starts `node dist/main.js` in `server/`. It runs with `PORT=3987`, the test database, and the four `*_BASE_URL` variables pointing at itself; `REQUIRE_DYESTUFF_SCAN=false` is set explicitly.
  - Global set-up migrates and seeds the test database.
  - The server's logs are not echoed: every injected fault is logged as an error, and the tests assert the behaviour instead.
- **Isolation (decision 2):** the `api` fixture runs before every test. It calls `POST /api/_sim/reset`, then the existing `resetWeighingSessions()` test helper (TRUNCATE on `weighingms_test` only). After the test it resets again, so no fault is left on.
- **Supervisor PIN (decision 3):** the `supervisorPin` fixture adds `SUP-E2E` with a random 6-digit PIN through `addTestSupervisor`, for the override test only. The test asserts that the PIN is not in the page HTML. It is never printed, and the run has no video.
- **`Station`, the UI driver:**
  - **Locators:** roles and visible texts from `en.ts` ("OK · Confirm", "Set weight", "Supervisor override", "Yes, quit", …), plus the existing test hooks (`weighed-now`, the rail's `data-seq`/`data-state`/`data-overridden`, the status line's `data-zone`). No product markup was added.
  - **`weigh()`:** follows the station's routine. On a scale that still carries the previous container, it takes that container off (simulation panel Remove), waits for the negative net, re-tares, sets the weight and confirms.
- **`StationApi`:** test set-up (`weighB24187(n)` confirms the first n components through the API, with remove + re-tare as at the station), fault switches, postings, and the stable error codes.
- **Step 30 table (decision 5):** each Step 30 test declares its scenario (a static `step30-scenario` annotation) and records Expected and Actual with `step30()`. The Actual text is built from what the test read on the screen and from the API (texts, status codes, timings). The reporter orders the rows as the Workbook does and marks Pass from the test result. A test that fails before recording still gets a FAIL row.
- **The specs, and what they assert:**
  - **Happy path (AC1):**
    - the queue shows B-24187 RELEASED;
    - the rail shows five components (3 kg dyes, 32 kg auxiliaries);
    - all five are weighed and confirmed through the UI;
    - V3 shows 5 of 5, YES, 35.322 kg, R. Karim and "CONFIRMED hh:mm:ss", with exactly 1 posting;
    - the ticket preview has the barcode image "Code 128 barcode of B-24187", and Print gives `201` and "Ticket printed · TKT-…";
    - F3 returns to the queue, where B-24187 is WEIGHED.
  - **Tolerance (AC2):**
    - 93.4 g: zone `near`, "DISPENSE — 0.6 g REMAINING", disabled, API `OUT_OF_TOLERANCE`;
    - 93.5 g, 94.0 g and 94.5 g: enabled;
    - 94.6 g: "OVER TOLERANCE — SURPLUS +0.6 g", the surplus panel, disabled, API `OUT_OF_TOLERANCE`.
  - **Invalid weight (decision 6):** 3100.0 g on the 3 kg scale is shown at its 3000.0 g capacity. The screen shows "READING OUT OF RANGE" with Confirm disabled, the API answers `OUT_OF_RANGE`, and the component stays ACTIVE.
  - **Overshoot (AC3):**
    - at 96.4 g the panel shows "Surplus +2.4 g (+2.6%) — over tolerance";
    - Remove 2.4 g brings it to 94.0 g: the panel hides, Confirm is enabled, and the rail shows "✓ 94.0";
    - the override path shows "OVERRIDE REQUESTED — AWAITING SUPERVISOR", then the PIN and reason are entered, the rail shows "✓ 96.4 · OVR", and the API records the component as `OVERRIDDEN`.
  - **D-13 failures (AC4):**
    - **Scale offline:** "SCALE OFFLINE" in under 2 s, Confirm disabled, the strip shows OFFLINE, the API answers `SCALE_UNAVAILABLE`; back online, it confirms.
    - **Scanner offline:** the strip shows the fault, and touch still opens the batch.
    - **OrgaTEX down at the queue:** "OrgaTEX unavailable" with Retry and no batch list; Retry loads the queue.
    - **OrgaTEX down at write-back:** the batch is COMPLETE, PENDING, with 0 postings. Retry gives CONFIRMED with 1 posting, and a further retry still leaves 1.
    - **Printer down:** "Printer unavailable — …", the key "Retry print", the batch still COMPLETE; Retry print → printed.
  - **AC5:**
    - **Re-tare:** 600.0 g goes to 0.0 g.
    - **Quit:** with 2 components confirmed, Quit on Yellow RGB, then "Yes, quit". The queue shows WEIGHING, and reopening resumes on Yellow RGB with "2 of 5 components weighed".
    - **Incomplete batch:** with 3 of 5 confirmed, `…/complete` and `…/ticket/print` both answer `409 BATCH_INCOMPLETE`, the station resumes on Sodium Sulphate, and there is no V3.

### Key Decisions (as approved)

1. The installed Chrome (`channel: 'chrome'`), no browser download.
2. Isolation: `/_sim/reset` plus clearing the weighing sessions on `weighingms_test`. No server change.
3. The supervisor PIN is generated per run.
4. The built server on :3987 against `weighingms_test`, serial (1 worker); Jest and Playwright are never run at the same time.
5. The Step 30 table comes from the run, through a reporter.
6. "Invalid weight" means a reading outside the scale range (`OUT_OF_RANGE`).
7. `npm run check` does not run the E2E suite, but it formats, lints and type-checks `playwright/`.
8. `test-results/` stays git-ignored; the report goes straight to `evidence/`.

### Deviations from Plan

1. **Video:** Playwright's video recording needs its own ffmpeg build, a separate download that I did not make without your OK. The happy-path spec records a **trace** instead (`trace: 'on'`): a screenshot of every step, which the HTML report also shows. In the Test stage I will turn that trace into `STEP-29-e2e-video.mp4` with the `ffmpeg-static` already used for the Step 23 video (scratchpad only, not a project dependency). If you prefer Playwright's own video, `npx playwright install ffmpeg` (a small download) plus `video: 'on'` would replace this.
2. **No "Simulate dispense" in the happy path:** every weight is set with Set weight. The dispense ramp adds timing for no extra assertion, and the story's edge case already asks for Set weight in assertions.
3. **Invalid weight** is in `tolerance.e2e.ts`, not a separate `invalid-weight.e2e.ts`. It shares the Yellow RGB set-up with the band tests.
4. **The config file is `playwright/playwright.config.ts`** (run with `-c playwright`), not at the repository root. That keeps every E2E file under the one `playwright/tsconfig.json`, so ESLint and the typecheck cover them without a root tsconfig.
5. **Scanner offline** has its own row ("Scanner unavailable"). The Workbook's table has no such row, but story AC4 and D-13 list it. **OrgaTEX unavailable** has two rows: at the queue and at write-back.

### Findings while writing the specs (not defects)

- **Capacity:** on the 32 kg scale, adding Soda Ash without first removing the Sodium Sulphate container exceeds the capacity, and the screen correctly shows "READING OUT OF RANGE". The specs now remove each container before re-taring, as an operator would.
- **Zone name below the band:** the zone just below the band is called `near`, and its status line is "DISPENSE — x REMAINING".
- **Capacity clamp:** the dummy scale shows an over-capacity reading at its capacity (3000.0 g) and flags it.
- **Error status:** tolerance and range refusals answer `422`, with the codes `OUT_OF_TOLERANCE` and `OUT_OF_RANGE`.

### Dependencies Added

- `@playwright/test` ^1.66.1 (root dev dependency). No browser was downloaded.

### Not yet verified

- `STEP-29-e2e-video.mp4` is not produced yet (Test stage, deviation 1).
- The final evidence comes from the Test stage's own `npm run test:e2e` run: the report and the Step 30 table are regenerated then.
