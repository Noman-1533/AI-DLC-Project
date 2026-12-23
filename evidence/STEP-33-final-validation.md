# Step 33 — Final human validation pack

**Question for the human gate:** *Did we build the product we intended to build?*
**Prepared:** 2026-12-23, from the repository at `10836c0` plus the uncommitted Step 28–32 evidence. This pack gathers the facts per source; **the verdict is the human validator's**, recorded at the end.

---

## 1. Product brief — does the product solve the defined problem?

Problem (`docs/brief.md`, restated in `requirements.md` Part 1): dyestuff is weighed by hand against a paper recipe with nothing recorded, so a failed shade cannot be traced to the recipe or the weighing.

| Business goal | Training success metric | What exists | Evidence |
|---|---|---|---|
| BO-01 Stop out-of-tolerance weighings | Confirmation impossible outside tolerance without supervisor override; boundary tests | Server refuses (`422 OUT_OF_TOLERANCE`), UI disables OK; override needs a supervisor PIN | STEP-22-tolerance-tests.txt, STEP-30 (Over/Under rows), STEP-24-* |
| BO-02 Component traceability | Every confirmed weighing stores target, actual, operator, scale, lot, container, tare, time | Stored per component, immutable | STEP-25-transaction.json |
| BO-04 Reconcile consumption | Completed batch posts actual consumption to (Dummy) OrgaTEX | Synchronous write-back, PENDING + Retry, posted once | STEP-26-request/response/writeback, STEP-30 (OrgaTEX rows) |
| BO-05 Faster investigation (Should) | A past batch's weighings can be reconstructed | Batch history and audit stored (story 004/012); no reporting UI (deferred) | bolt 014 walkthroughs |
| BO-06 Throughput guard (Should) | Full B-24187 through the UI without dead ends | Done end to end | STEP-29-e2e-video.mp4 |
| BO-03 Reduce rework | Not measurable in training | — | Won't (this intent) |

**Limits the validator should weigh:**
- Everything runs against Dummy APIs (OrgaTEX, scales, scanner, printer). Nothing in the brief is confirmed by FCI (41 open questions; assumptions A-01…A-15).
- Deferred at Checkpoint 1: offline operation and deferred sync, the history search/reporting UI, the supervisor remote view, calibration enforcement, and multi-language support (English only; text externalised).
- Surplus compensation: the prototype's recalculation was **not** built. The operator gets recovery options instead (Step 24 decision, Option A).

## 2. UI/UX — does the app reproduce the intended experience?

From Step 28 (`evidence/STEP-28-ui-validation/`): all three screens match the prototype in layout, labels, units, states and keys.

The deliberate differences come from approved decisions:
- The bar's maximum is calculated as target × 4/3 (D-05).
- The supervisor override is offered only outside tolerance (ADR-005).
- Overshoot recovery replaces recalculation.
- Components follow a fixed order.
- No data is hard-coded in the UI.

**Three cosmetic differences remain open:**
- No row is highlighted in the queue before a batch is opened.
- The status strip shows "ORGATEX" with no "LINKED hh:mm" time.
- The station id reads "STN-01" instead of "STATION 01".

## 3. Requirements — does every approved requirement have an implementation?

**Functional: FR-1…FR-21 each map to at least one story, and all those stories are complete** (`memory-bank/story-index.md`, Step 31):

| FR | Stories (unit/story) | FR | Stories |
|---|---|---|---|
| FR-1 Batch queue | 001/001, 003/001, 006/002 | FR-12 Tolerance | 004/003, 006/003 |
| FR-2 Batch selection | 001/002, 003/002, 004/001, 006/002 | FR-13 Confirmation | 004/006, 006/004 |
| FR-3 Recipe loading | 003/003, 006/003 | FR-14 Overshoot | 004/008, 006/005 |
| FR-4 Component identification | 004/005, 006/004 | FR-15 Progression | 004/001, 004/007, 006/004 |
| FR-5 Dyestuff lot | 003/003 | FR-16 Batch completion | 004/010, 006/006 |
| FR-6 Container | 003/003 | FR-17 OrgaTEX write-back | 001/002, 004/011, 006/006 |
| FR-7 Tare | 004/004, 006/004 | FR-18 Ticket | 005/001–003, 006/006 |
| FR-8 Scale selection | 004/002 | FR-19 Operator traceability | 004/001, 004/012, 006/001 |
| FR-9 Live weight | 002/001, 002/003 | FR-20 Device/integration failure | 001/003, 002/003, 002/004, 004/011, 004/013, 005/002, 006/001 |
| FR-10 Target | 004/003 | FR-21 Supervisor override | 004/009, 006/005 |
| FR-11 Remaining | 004/003 | | |

**Non-functional:** NFR-1…NFR-18 are each referenced by stories or bolts. These were checked directly:

| NFR | Result | Source |
|---|---|---|
| NFR-3 durable confirmation | Process-kill test passes (3/3) | `npm run test:process` |
| NFR-5 idempotent write-back | A second Retry still leaves exactly 1 posting | STEP-30 |
| NFR-8 gloved operation | Keys measured at 62 px | bolt 011 test walkthrough |
| NFR-10 prototype fidelity | Passed the Step 28 comparison | STEP-28 |
| NFR-13 secret handling | The PIN never appears on the page | E2E overshoot test |
| NFR-17 coverage | Domain branch coverage **100%** (163/163, 12 files). Server statements 99.41%, lines 99.67%, branches 87.69% | `npm run test:cov`, 2026-12-23 |
| NFR-18 E2E | Playwright run passes 14/14 | STEP-29 |

**Status records:** consistent, except that `units.md` and `story-index.md` still carry their inception-time status (Step 31).

## 4. Acceptance criteria — can every important behaviour be demonstrated?

All 34 stories are complete. Each bolt's test walkthrough checks its stories' criteria. The behaviours Step 35 will demonstrate already have recorded proof:

| Behaviour | Proof |
|---|---|
| Queue, B-24187 selection, five components | STEP-19-batch-screen.png, STEP-20-weigh-screen.png |
| 3 kg → 32 kg scale switch, g → kg | STEP-21-scale-switch.png |
| Invalid weight blocked; confirmation enabled in tolerance | STEP-22-tolerance-ui.png, STEP-30 |
| All five components completed | STEP-23-five-component-demo.mp4, STEP-29-e2e-video.mp4 |
| OrgaTEX request, response, stored transaction | STEP-26-request.png, STEP-26-response.png, STEP-25-transaction.json |
| Ticket generated and printed | STEP-27-ticket.png, STEP-27-ticket-ui.png |

## 5. Tests — can the behaviour be proven automatically?

| Suite | Command | Result |
|---|---|---|
| Server unit + integration | `npm run check` / `npm run test:cov -w server` | 762/762 |
| Client (Vitest + Testing Library) | `npm run check` | 260/260 |
| Process durability | `npm run test:process` | 3/3 |
| End-to-end (Playwright, Chrome) | `npm run test:e2e` | 14/14, including the 9 Workbook failure scenarios |

Format, lint and typecheck (server, client, `playwright/`) run inside `npm run check`.

---

## Human verdict

| Source | Validator's judgement (✓ / ✗ / note) |
|---|---|
| 1. Product brief | ✓ (validated as a whole) |
| 2. UI/UX | ✓ (validated as a whole) |
| 3. Requirements | ✓ (validated as a whole) |
| 4. Acceptance criteria | ✓ (validated as a whole) |
| 5. Tests | ✓ (validated as a whole) |

**Did we build the product we intended to build?** **Yes** — validated by the human validator (Noman-1533) on 2026-12-23, answer given in chat: "Yes, validated".
