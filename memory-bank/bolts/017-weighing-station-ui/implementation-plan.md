---
stage: plan
bolt: 017-weighing-station-ui
created: 2026-12-23T09:51:34Z
---

## Implementation Plan: weighing-station-ui (bolt 017)

### Objective

Automate, with Playwright, the complete B-24187 batch and the Workbook Step 30 failure scenarios through the real UI, the real server and the dummies. Produce the Step 29 and Step 30 evidence from real runs.

### Story in scope

- **008-end-to-end-batch-and-failure-scenarios** (Must). Requirements: NFR-18, FR-1–FR-21 end to end, D-13, WB-29, WB-30.

### Deliverables

1. **Playwright set-up:**
   - `@playwright/test` as a root dev dependency;
   - `playwright.config.ts` at the root;
   - specs in `playwright/*.e2e.ts` (coding standards: `playwright/` folder, `*.e2e.ts` names);
   - a root script `npm run test:e2e`.
2. **Specs** (each test starts with `POST /api/_sim/reset` plus a session clean-up, Decision 2). The scenario list is in §1.
3. **Evidence:**
   - `evidence/STEP-29-playwright-report/` (the Playwright HTML report);
   - `evidence/STEP-29-e2e-video.mp4` (the happy path, recorded by Playwright);
   - `evidence/STEP-30-failure-tests.md` (Scenario | Expected | Actual | Pass, filled in by a small reporter from the run's results, Decision 5).
4. `implementation-walkthrough.md` and, in the Test stage, `test-walkthrough.md`.

No product code is planned. Server and client stay as they are. If a spec exposes a defect, I will stop and report it at the checkpoint rather than fix it silently.

### 1. Scenarios

| Spec | Scenario | Asserted through the UI (texts from `en.ts`, codes from the API) |
|------|----------|------------------------------------------------------------------|
| `happy-path.e2e.ts` | **AC1, Workbook Step 29** | Queue → B-24187 → Blue RSPL, Red RB, Yellow RGB on the 3 kg scale; Sodium Sulphate, Soda Ash on the 32 kg scale. Each is weighed with the simulation panel's Set weight and then confirmed. Then V3 shows 5 of 5 / YES / 35.322 kg and "CONFIRMED". Exactly 1 OrgaTEX posting. Print ticket gives "Ticket printed · TKT-…" and the barcode image of B-24187. Next batch shows the queue with B-24187 WEIGHED. Recorded on video. |
| `tolerance.e2e.ts` | **AC2, under/over tolerance** | Yellow RGB at 93.4 / 93.5 / 94.0 / 94.5 / 94.6 g → OK · Confirm disabled / enabled / enabled / enabled / disabled, with the zone texts. |
| `overshoot.e2e.ts` | **AC3** | Overshoot → the surplus panel; removal back into the band → panel hidden, Confirm enabled. Another overshoot → Supervisor override with a per-run PIN (Decision 3) → "✓ … · OVR" and OVERRIDDEN in the audit. |
| `failures.e2e.ts` | **AC4, D-13** | **Scale offline:** "SCALE OFFLINE", Confirm disabled, the strip shows OFFLINE; back online → Confirm again.<br>**Scanner offline:** the strip shows the fault, touch selection still works.<br>**Printer unavailable:** "Printer unavailable" + Retry print, the batch stays complete; the printer back → printed.<br>**OrgaTEX unavailable at the queue:** the queue shows "OrgaTEX unavailable"; OrgaTEX back → the queue loads.<br>**OrgaTEX unavailable at write-back:** "PENDING · OrgaTEX unavailable" + Retry; OrgaTEX back → Retry → CONFIRMED, exactly 1 posting. |
| `retare-quit.e2e.ts` | **AC5, Step 30 Re-tare / Quit / Incomplete batch** | **Re-tare:** the readout returns to 0.<br>**Quit:** back to the queue; reopening B-24187 resumes at the right component with the earlier ones ✓.<br>**Incomplete batch:** with 3 of 5 confirmed there is no Confirm & print screen, and `POST …/complete` and `…/ticket/print` answer `409 BATCH_INCOMPLETE`. |
| `invalid-weight.e2e.ts` | **Step 30 "Invalid weight"** (Decision 6) | A reading outside the scale range (over capacity) → Confirm refused (`OUT_OF_RANGE`), the component stays unconfirmed. |

AC6 (`npm run test:e2e` all pass) is the run itself.

### 2. Dependencies

- **Units 001–005 and bolts 008–016:** everything under test. No change expected.
- **`@playwright/test` ^1.66 (dev):** the E2E framework required by tech-stack.md and the Workbook.
- **Google Chrome**, already installed on this machine: used through Playwright's `channel: 'chrome'` (Decision 1).
- **`weighingms_test`** (data-stack.md: "Automated tests (Jest, Playwright)") and the `server/test/test-db.ts` helpers.
- **ffmpeg** (`ffmpeg-static`, already used for the Step 23 video): turns Playwright's `.webm` into the `.mp4` the Workbook asks for. It runs from the scratchpad and is not added to the project.

### 3. Decisions (for approval)

1. **Browser: the installed Chrome (`channel: 'chrome'`)**, not Playwright's own Chromium (a ~150 MB download, noted in bolt 001's plan). Same engine, nothing downloaded. Another machine needs Chrome, or `npx playwright install chromium` with the channel removed.
2. **Isolation: `/api/_sim/reset` + clearing the weighing sessions on `weighingms_test`.** `/_sim/reset` resets OrgaTEX, the scales, the scanner and the printer, but not WeighingMS's own sessions, records and audit events. A second run would otherwise hit "Batch already weighed". Before each test, a Playwright fixture calls `/_sim/reset` and the existing test helper `resetWeighingSessions()` (TRUNCATE, the clean-up ADR-004 allows for tests). The helper refuses any database other than `weighingms_test`. *Alternative, not proposed:* make `/_sim/reset` delete sessions in the server too. That is a product change no story asks for, and it would erase the insert-only audit trail in training.
3. **Supervisor PIN: generated per run.** Global set-up adds a test supervisor with a random PIN (the existing `addTestSupervisor` helper, as the Jest tests do) and passes the PIN to the override spec in memory. The README's training PIN is not used, and no PIN is written to logs, reports or the video.
4. **The server under test:**
   - Playwright's `webServer` builds the client and server, then starts `node server/dist/main.js` on port **3987**;
   - `DATABASE_URL` points at `weighingms_test`, and the four `*_BASE_URL` variables point at that same server;
   - global set-up runs `prisma migrate deploy` + `prisma db seed` first, as the Jest global set-up does.
   Port 3987 avoids 3000 (Docker), 5173 (Vite) and 3988 (manual evidence runs). The specs run **serially** (one worker), because they share one station, one set of dummies and one database. Jest and Playwright are not run at the same time.
5. **Step 30 table from real results:**
   - each Step 30 test carries an annotation with the Workbook's scenario name, the expected behaviour and the actual behaviour it observed;
   - a small custom reporter (`playwright/failure-matrix-reporter.ts`) writes `evidence/STEP-30-failure-tests.md` from those annotations and the test status.
   Nothing in the table is typed by hand.
6. **"Invalid weight"** is in Step 30's test list but not in its table, and no requirement defines it. I propose to read it as "a reading the scale cannot give legitimately (outside the scale range)", which the server refuses with `OUT_OF_RANGE`. It gets its own row in the Step 30 table. If you meant something else (for example, a wrong dyestuff scan), say so and I will test that instead.
7. **`npm run check` stays as it is.** It does not run the E2E suite, which needs a build, a browser and minutes. `npm run test:e2e` is separate, as the bolt's expected outcome lists it. The `playwright/` folder is still linted, formatted and type-checked by `npm run check`.
8. **Generated output stays out of git:** `test-results/` and `playwright-report/` are ignored. The evidence report is written straight to `evidence/STEP-29-playwright-report/`.

### 4. Technical approach

- **Selectors:** roles and visible texts from `en.ts` (for example the "OK · Confirm" button, "Set weight", the `role=status` line). Only a few stable class hooks are used where a role doesn't exist (the `.ticket` preview, `.summary` rows). No scenario data is added to the UI.
- **Weights:** set with the simulation panel's **Set weight** (story edge case: no ramp timing in assertions). Only the happy-path video shows one **Simulate dispense** for realism, and its assertions still use Set weight.
- **Faults:** switched through the simulation panel's fault toggles where the panel has one, otherwise through `/api/_sim/...` from the test's `request` fixture. They are always restored in `finally`/`afterEach`.
- **API assertions:** made through Playwright's `request` fixture (postings, audit, `409` codes). Nothing is read directly from the database except the clean-up of Decision 2.

### 5. Acceptance criteria

- [ ] AC1: the happy path passes through the UI with the values above, and exactly 1 posting.
- [ ] AC2: the Yellow RGB band matrix 93.4–94.6 g.
- [ ] AC3: the overshoot panel, recovery by removal, and override → OVERRIDDEN.
- [ ] AC4: scale, scanner, printer, OrgaTEX-at-queue and OrgaTEX-at-write-back failures, with recovery (the write-back retry posts once).
- [ ] AC5: re-tare resets the readout; quit then resume at the right component; an incomplete batch cannot complete.
- [ ] AC6: `npm run test:e2e` is all green. The Step 29 report and video and the Step 30 table come from that run.
- [ ] `npm run check` stays green, with the new `playwright/` files linted and type-checked.

### 6. Not in this bolt

- **Workbook Step 28** (side-by-side UI/UX validation against the prototype). It is the first step of the final validation that this bolt enables (WB-28 → WB-35), and it uses the V1–V3 screens as built.
- Performance and load testing (story: out of scope).
