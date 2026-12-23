# FINAL-EVIDENCE — WeighingMS (Workbook Step 34)

**Date:** 2026-12-23 · **Code:** `master` at `10836c0` (bolt 017), all 17 bolts complete
**Test results behind this matrix:**
- Server: 762/762 (`npm run check`, and `npm run test:cov` on 2026-12-23). Domain branch coverage 100%.
- Client: 260/260.
- Process durability: 3/3 (`npm run test:process`).
- End-to-end: 14/14 (`npm run test:e2e`, Playwright, Chrome).

**Human validation:** Step 33, "Yes, validated" (`STEP-33-final-validation.md`).

## Matrix

| Requirement | UI | API | Code | Test | Evidence | Result |
|---|---|---|---|---|---|---|
| Batch queue | ✓ | ✓ | ✓ | ✓ | STEP-19-batch-screen.png, STEP-19-network.png, STEP-17-api-response.png | ✅ PASS |
| Batch selection | ✓ | ✓ | ✓ | ✓ | STEP-19-batch-screen.png, STEP-20-weigh-screen.png, STEP-29-e2e-video.mp4 | ✅ PASS |
| Recipe | ✓ | ✓ | ✓ | ✓ | STEP-20-weigh-screen.png, STEP-17-dummy-data.json | ✅ PASS |
| Scale selection | ✓ | ✓ | ✓ | ✓ | STEP-21-scale-switch.png, STEP-21-scale-api.png | ✅ PASS |
| Live weight | ✓ | ✓ | ✓ | ✓ | STEP-21-scale-api.png, STEP-23-five-component-demo.mp4 | ✅ PASS |
| Tolerance | ✓ | — | ✓ | ✓ | STEP-22-tolerance-ui.png, STEP-22-tolerance-tests.txt, STEP-30-failure-tests.md | ✅ PASS |
| Lot tracking | ✓ | ✓ | ✓ | ✓ | STEP-20-weigh-screen.png, STEP-25-transaction.json | ✅ PASS |
| Container/tare | ✓ | ✓ | ✓ | ✓ | STEP-25-confirmation.png, STEP-25-transaction.json, STEP-30 (Re-tare) | ✅ PASS |
| Component progression | ✓ | ✓ | ✓ | ✓ | STEP-23-five-component-demo.mp4, STEP-23-progression-log.txt, STEP-30 (Quit, Incomplete batch) | ✅ PASS |
| Overshoot | ✓ | ✓ | ✓ | ✓ | STEP-24-overshoot-ui.png, STEP-24-overshoot-test.png, STEP-24-overshoot-decision.md | ✅ PASS |
| OrgaTEX write-back | ✓ | ✓ | ✓ | ✓ | STEP-26-request.png, STEP-26-response.png, STEP-26-writeback.json, STEP-26-ui.png, STEP-30 (OrgaTEX) | ✅ PASS |
| Ticket | ✓ | ✓ | ✓ | ✓ | STEP-27-ticket.png, STEP-27-ticket-ui.png, STEP-27-printer-api.png, STEP-27-ticket-test.png | ✅ PASS |

**Result: 12 of 12 PASS.**

In the Tolerance row, "—" in the API column follows the Workbook. No endpoint exists only for tolerance. The server evaluates every reading through `GET /api/station/sessions/:id/live` and refuses out-of-band confirmations with `422 OUT_OF_TOLERANCE`.

Paths below are relative to `server/src/modules/` (server code), `server/test/` (API/DB tests), `client/src/` (UI) and `playwright/` (E2E). All API routes are under `/api`.

## Where each row lives

### Batch queue (FR-1)
- **UI:**
  - `views/QueueView.tsx`: the Select-batch screen.
  - `hooks/useScannerInput.ts`: scan a batch card.
- **API:**
  - `GET /station/batches`: the station queue.
  - Dummy OrgaTEX `GET /batches`.
- **Code:**
  - `batches/domain/station-batch.ts`
  - `batches/application/station-batch.service.ts`
  - `orgatex-gateway/dummy-orgatex.adapter.ts`
- **Tests:**
  - `station-batch.spec.ts`, `station-batch.service.spec.ts`
  - `station-batches.api.spec.ts`, `dummy-orgatex.api.spec.ts`
  - `QueueView.test.tsx`
  - E2E `happy-path.e2e.ts`; `failures.e2e.ts` (OrgaTEX unavailable at the queue).

### Batch selection (FR-2)
- **UI:** the queue row or scan opens `views/weigh/WeighView.tsx`.
- **API:**
  - `POST /station/batches/:batchId/select`
  - `POST /station/sessions`: start or resume the session.
- **Code:**
  - `batches/application/station-batch.service.ts`
  - `weighing/application/session.service.ts`
  - `weighing/domain/weighing-session.ts`
- **Tests:**
  - `station-batches.api.spec.ts`, `weighing-session.api.spec.ts`, `session.service.spec.ts`
  - `App.test.tsx`
  - E2E `happy-path.e2e.ts`

### Recipe (FR-3)
- **UI:** `views/weigh/RecipeRail.tsx` (five components, swatches, targets, states).
- **API:**
  - `GET /station/batches/:batchId/recipe`
  - Dummy OrgaTEX `GET /batches/:batchId/recipe`
- **Code:**
  - `batches/domain/station-recipe.ts`
  - `dummy-orgatex/infrastructure/scenario-loader.ts`: seed B-24187.
- **Tests:**
  - `station-recipe.spec.ts`, `seed-scenario.spec.ts`, `station-batches.api.spec.ts`
  - `WeighView.test.tsx`

### Scale selection (FR-8)
- **UI:** `views/weigh/ComponentHeader.tsx` (Scale selected badge, "automatic"), with g/kg formatting in `format.ts`.
- **API:**
  - `GET /scales`
  - `GET /station/sessions/:id` (the selected scale per component)
- **Code:**
  - `weighing/domain/scale-selection.ts`
  - `weighing/application/scale-catalog.ts`
- **Tests:**
  - `scale-selection.spec.ts`, `weighing-session.api.spec.ts`
  - `format.test.ts`
  - E2E `happy-path.e2e.ts` (Sodium Sulphate on the 32 kg scale)

### Live weight (FR-9, NFR-1)
- **UI:**
  - `views/weigh/LiveDisplay.tsx` (Weighed now / Still to weigh / Target, bar)
  - `hooks/useLiveWeight.ts` (10 Hz polling)
- **API:**
  - `GET /scales/:scaleId/weight`
  - `GET /station/sessions/:id/live`
- **Code:**
  - `scale-gateway/dummy-scale.adapter.ts`
  - `dummy-devices/scales/simulated-scale.ts`
  - `weighing/application/live-evaluation.service.ts`
- **Tests:**
  - `simulated-scale.spec.ts`, `dummy-scale.api.spec.ts`, `scale-gateway.api.spec.ts`
  - `live-evaluation.service.spec.ts`
  - `useLiveWeight.test.tsx`
  - E2E `failures.e2e.ts` (scale offline detected within 2 s)

### Tolerance (FR-10–FR-12)
- **UI:** the band, caption and status line in `views/weigh/LiveDisplay.tsx`; OK is enabled only within tolerance (`ActionKeys.tsx`).
- **API:** through `GET /station/sessions/:id/live` and the confirm refusal, as noted under the matrix.
- **Code:** `weighing/domain/weight-evaluation.ts` (integer mg, zones UNDER/NEAR/OK/OVER, bar maximum D-05).
- **Tests:**
  - `weight-evaluation.spec.ts` (boundaries), `weighing-commands.api.spec.ts`
  - `WeighView.test.tsx`
  - E2E `tolerance.e2e.ts` (under, over, invalid weight)

### Lot tracking (FR-5)
- **UI:** `views/weigh/ComponentHeader.tsx` (DYE code · LOT).
- **API:**
  - `GET /station/batches/:batchId/recipe` (lot per component)
  - `GET /station/batches/:batchId/records`
- **Code:**
  - `batches/domain/station-recipe.ts`
  - `weighing/domain/weighing-record.ts`
  - `weighing/infrastructure/weighing-record.repository.ts`
- **Tests:**
  - `station-recipe.spec.ts`, `station-batches.api.spec.ts`
  - `weighing-session.db.spec.ts`, `insert-only.db.spec.ts`

### Container/tare (FR-6, FR-7)
- **UI:**
  - `views/weigh/ComponentHeader.tsx` (CONTAINER · TARE)
  - Re-tare (F2) in `ActionKeys.tsx` and `hooks/useWeighKeys.ts`
- **API:**
  - `GET /station/containers`
  - `POST /station/sessions/:id/components/:seq/retare`
  - `POST /scales/:scaleId/tare`
- **Code:**
  - `batches/infrastructure/container.repository.ts`
  - `weighing/application/activation-tare.ts`
  - `weighing/domain/component-command-policy.ts`
- **Tests:**
  - `component-command-policy.spec.ts`, `weighing-commands.api.spec.ts`
  - `WeighView.actions.test.tsx`
  - E2E `retare-quit.e2e.ts`

### Component progression (FR-13, FR-15, NFR-3, NFR-4)
- **UI:**
  - OK · Confirm (F1) and Quit (F4) with `QuitDialog.tsx`
  - The rail's ✓ actual; "n of 5 components weighed"
- **API:**
  - `POST /station/sessions/:id/components/:seq/confirm`
  - `POST /station/sessions/:id/components/:seq/quit`
- **Code:**
  - `weighing/domain/weighing-session.ts`
  - `weighing/application/component-commands.service.ts`
  - `weighing/infrastructure/session.repository.ts`
- **Tests:**
  - `weighing-session.spec.ts`, `component-commands.service.spec.ts`, `weighing-commands.api.spec.ts`
  - `confirm-durability.process.spec.ts` (process kill)
  - E2E `happy-path.e2e.ts`, `retare-quit.e2e.ts`

### Overshoot (FR-14, FR-21)
- **UI:**
  - `views/weigh/SurplusPanel.tsx` (surplus %, recovery options)
  - `views/weigh/OverrideDialog.tsx` (supervisor PIN, OVR marker)
- **API:**
  - `POST …/override-request`
  - `POST …/override-request/cancel`
  - `POST …/override`
  - `GET /station/supervisors`
- **Code:**
  - `weighing/domain/surplus-policy.ts`
  - `weighing/domain/override-policy.ts`
  - `weighing/infrastructure/scrypt-pin-hasher.ts`
- **Tests:**
  - `override-policy.spec.ts`, `weight-evaluation.spec.ts` (surplus)
  - `weighing-override.api.spec.ts`, `scrypt-pin-hasher.spec.ts`
  - `WeighView.override.test.tsx`
  - E2E `overshoot.e2e.ts`

### OrgaTEX write-back (FR-16, FR-17, NFR-5)
- **UI:** `views/done/DoneView.tsx` ("Written to OrgaTEX" CONFIRMED / PENDING + Retry).
- **API:**
  - `POST /station/sessions/:id/complete`
  - `POST /station/sessions/:id/write-back`
  - Dummy OrgaTEX `POST /batches/:batchId/consumption`
- **Code:**
  - `weighing/domain/completion-policy.ts`
  - `weighing/application/completion.service.ts`
  - `orgatex-gateway/dummy-orgatex.adapter.ts`
- **Tests:**
  - `completion-policy.spec.ts`, `completion.service.spec.ts`
  - `weighing-completion.api.spec.ts`, `dummy-orgatex-write.api.spec.ts`, `orgatex-consumption-race.spec.ts` (posted once)
  - `DoneView.test.tsx`
  - E2E `failures.e2e.ts`

### Ticket (FR-18)
- **UI:** `views/done/TicketPreview.tsx`, with Print / Retry print / Reprint (F1) in `DoneView.tsx`.
- **API:**
  - `GET /station/sessions/:id/ticket`
  - `POST /station/sessions/:id/ticket/print`
  - Dummy printer `POST /tickets`
- **Code:**
  - `tickets/domain/ticket-layout.ts`
  - `tickets/domain/barcode.ts` (Code 128, T-06)
  - `tickets/application/ticket.service.ts`
  - `printer-gateway/dummy-printer.adapter.ts`
- **Tests:**
  - `ticket-layout.spec.ts`, `barcode.spec.ts` (decoded), `ticket.service.spec.ts`
  - `ticket.api.spec.ts`, `dummy-printer.api.spec.ts`
  - `DoneView.test.tsx`
  - E2E `happy-path.e2e.ts`; `failures.e2e.ts` (printer unavailable)

## Supporting evidence

| Area | Evidence |
|---|---|
| End-to-end run | STEP-29-playwright-report/, STEP-29-e2e-video.mp4 |
| Failure scenarios | STEP-30-failure-tests.md (11 rows, all PASS) |
| Prototype fidelity | STEP-28-ui-validation/ |
| Project state | STEP-31-project-status.png, STEP-32-final-dashboard.png |
| Human validation | STEP-33-final-validation.md |

## Known limits

- **Training scope:** every integration runs against Dummy APIs, and nothing in the BRD is confirmed by FCI.
- **Deferred at Checkpoint 1:** offline operation and deferred sync, the history/reporting UI, the supervisor remote view, calibration enforcement, and multi-language support.
- **Surplus compensation:** recalculation was replaced by recovery options (Step 24 decision).
- **Open from Step 28:** three cosmetic differences from the prototype.
- **Open from Step 31:** `units.md` and `story-index.md` still carry their inception-time status.
