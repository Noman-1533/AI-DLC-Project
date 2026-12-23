---
stage: test
bolt: 017-weighing-station-ui
created: 2026-12-23T11:04:31Z
---

## Test Report: weighing-station-ui (bolt 017)

### Summary

- **End to end:** the final `npm run test:e2e` (a fresh client and server build, then the suite) passed **14/14** in 3.0 minutes, with no retries (`retries: 0`). It ran in the installed Chrome against the built server on `weighingms_test` (port 3987). The same 14 also passed in the full Implement run (2.7 minutes).
- **Gates:**
  - `npm run check` passes: 762/762 server and 260/260 client tests, with format, lint and typecheck now covering `playwright/`;
  - `npm run test:process` passes 3/3.
- **Coverage:** unchanged. No server or client code changed in this bolt; the suite is verification only (story: "This story *is* the Playwright suite").
- **Evidence:**
  - **`evidence/STEP-29-playwright-report/`:** the Playwright HTML report of the final run (13 MB, mostly the happy-path trace).
  - **`evidence/STEP-29-e2e-video.mp4`:** 20 s, H.264, 798 × 624, made from the happy-path trace's 214 screencast frames with their real timing (Implement deviation 1).
  - **`evidence/STEP-30-failure-tests.md`:** the Scenario | Expected | Actual | Pass table, written by the reporter from the final run. 11 rows, all ✅ PASS.

### Test Files

- [x] `playwright/happy-path.e2e.ts` (1): Workbook Step 29 / AC1, the whole B-24187 batch through the UI.
- [x] `playwright/tolerance.e2e.ts` (3): Under tolerance, Over tolerance (AC2's 93.4 / 93.5 / 94.0 / 94.5 / 94.6 g matrix across the two), and Invalid weight.
- [x] `playwright/overshoot.e2e.ts` (2): the surplus panel with recovery by removal; the supervisor override → OVERRIDDEN.
- [x] `playwright/failures.e2e.ts` (5): scale offline, scanner offline, OrgaTEX unavailable at the queue and at write-back, printer unavailable.
- [x] `playwright/retare-quit.e2e.ts` (3): Re-tare, Quit and resume, Incomplete batch.
- [x] **Support files:** `fixtures.ts`, `failure-matrix-reporter.ts`, `global-setup.ts`, `e2e-env.ts`, `playwright.config.ts`, `tsconfig.json`. They are exercised by every run and linted and type-checked by `npm run check`.

### Acceptance Criteria Validation

Story 006/008:
- ✅ **AC1, a reset scenario → queue → B-24187 → 5 components in order via the simulation (3 kg for the dyes, 32 kg for the auxiliaries) → V3 with 35.322 kg → write-back CONFIRMED (exactly one posting) → ticket 201 with barcode B-24187 → Next batch shows WEIGHED:**
  - `happy-path.e2e.ts`; the report; the video.
  - Each 3 kg / 32 kg label is asserted on the rail.
  - The posting count is read from the Dummy OrgaTEX; the print answer's status is 201; the barcode image is named "Code 128 barcode of B-24187".
- ✅ **AC2, Yellow RGB at 93.4 / 93.5 / 94.0 / 94.5 / 94.6 g → Confirm disabled / enabled / enabled / enabled / disabled:** `tolerance.e2e.ts`. The two disabled cases are also refused by the API: `422 OUT_OF_TOLERANCE`.
- ✅ **AC3, overshoot → the surplus panel; recovery by removal works; the override path records OVERRIDDEN:** `overshoot.e2e.ts`. The API reads component 3 as `OVERRIDDEN`, and the PIN is not in the page HTML.
- ✅ **AC4, each failure (scale offline, scanner offline, printer unavailable, OrgaTEX unavailable at the queue and at write-back) → the D-13 behaviour, and recovery (the write-back retry posts once):**
  - `failures.e2e.ts`;
  - the scale fault was shown after **337 ms** (D-13: ≤ 2 s);
  - the write-back retry gave 1 posting, and a further retry still left 1.
- ✅ **AC5, re-tare resets the readout; quit leaves the batch resumable at the right component:** `retare-quit.e2e.ts`. 600.0 g goes to 0.0 g. After Quit, the batch resumes on Yellow RGB with "2 of 5 components weighed".
- ✅ **AC6, `npm run test:e2e` → all pass (WB-29/30 evidence):** the final run, 14/14.
- ✅ **Edge case, flaky ramp timing → assertions use Set weight:** every assertion uses Set weight. The only ramp is Remove, which the tests wait on by its settled value.

Workbook:
- ✅ **Step 29:** `STEP-29-playwright-report/` and `STEP-29-e2e-video.mp4`.
- ✅ **Step 30:** `STEP-30-failure-tests.md`. It has every row the Workbook asks for (Scale, OrgaTEX, Printer unavailable; Over tolerance; Under tolerance; Re-tare; Quit; Incomplete batch), plus Invalid weight (from the Workbook's test list), Scanner unavailable (D-13), and OrgaTEX at both points.

Bolt expected outcome:
- ✅ `npm run test:e2e` is green, and `STEP-29-playwright-report/` exists.
- ✅ `STEP-30-failure-tests.md` has Scenario | Expected | Actual | Pass filled in from real runs.

### Issues Found

1. **None in the product.** No test exposed a defect, and no product code changed.
2. **Video source:** the video is made from the trace's screencast frames (798 × 624), not Playwright's own recorder, which needs its ffmpeg download (Implement deviation 1). The frames come from the same run as the report. A spot check of frames showed the operator picker, Red RB in tolerance, the Soda Ash container change, and V3 with the ticket printed.
3. **Report size:** the HTML report is 13 MB because it embeds the happy-path trace. That trace is what makes every step viewable in the report.

### Notes

- **Where it ran:** the built server on port 3987 against `weighingms_test`. Playwright stopped it at the end of the run. The dev database was not touched.
- **Generated files:** `test-results/` (the raw trace) stays git-ignored. The video was encoded in the scratchpad with `ffmpeg-static`, which is not a project dependency.
- **Supervisor PIN:** generated per test, used only through the dialog, never printed. The happy path has no override, so the video contains no PIN.
