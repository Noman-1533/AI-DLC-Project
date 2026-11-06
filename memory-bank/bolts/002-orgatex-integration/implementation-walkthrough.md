---
stage: implement
bolt: 002-orgatex-integration
created: 2026-11-06T02:26:00Z
---

## Implementation Walkthrough: orgatex-integration (bolt 002)

### Summary

The Dummy OrgaTEX contract is now complete for the training build. WeighingMS can set a batch to WEIGHING and post its consumption through `ORGATEX_GATEWAY`; each posting is stored exactly once per Idempotency-Key and marks the batch WEIGHED. Trainers can read the stored postings, switch the Dummy OrgaTEX off and on, and reset the scenario. Everything new under `/api/_sim` is training-only.

### Structure Overview

The work stays inside the unit's two existing modules, plus one new training module:

- **Dummy OrgaTEX** (`modules/dummy-orgatex`) gains the write side. The main controller now has a guard that answers 503 while the training fault is on. A second controller holds the OrgaTEX training controls. The repository remains the only code that touches the `orgatex` schema, and it now also owns the seed loader so the running server can reuse it for the reset.
- **OrgaTEX gateway** (`modules/orgatex-gateway`) gains two operations. The adapter uses one HTTP call path for reads and writes and passes OrgaTEX business errors through unchanged; outages become `ORGATEX_UNAVAILABLE`.
- **Training sim** (`modules/training-sim`) is new. It owns `POST /api/_sim/reset` and a registry that dummies join at startup, so later bolts can add their own reset steps without changing it.

Idempotency lives in the database: a unique (batch, key) constraint plus the stored receipt and a hash of the request body.

### Completed Work

**Database**
- [x] `server/prisma/schema.prisma` - adds the consumption posting and consumption line tables to the `orgatex` schema, a line-result enum, and the unique (batch, Idempotency-Key) rule
- [x] `server/prisma/migrations/20261105123757_orgatex_consumption/` - creates those tables, applied to both databases
- [x] `server/prisma/seed.ts` - now imports the seed loader from its new location

**Dummy OrgaTEX**
- [x] `server/src/modules/dummy-orgatex/infrastructure/scenario-loader.ts` - moved from `prisma/seed/load-scenario.ts`; finds the same JSON file from both source and build; a reload also deletes postings
- [x] `server/src/modules/dummy-orgatex/infrastructure/orgatex.repository.ts` - adds the conditional status change, posting lookup by key, the single transaction that stores a posting and marks the batch WEIGHED, the postings list and the scenario reload
- [x] `server/src/modules/dummy-orgatex/application/dummy-orgatex.service.ts` - adds the WEIGHING rule, the idempotent consumption rule (key check, body hash, replay, conflict, batch-state checks, concurrent-request handling), the postings read, the fault switch and the reset
- [x] `server/src/modules/dummy-orgatex/application/orgatex-fault.state.ts` - the in-memory OrgaTEX outage flag
- [x] `server/src/modules/dummy-orgatex/orgatex-available.guard.ts` - answers 503 `ORGATEX_UNAVAILABLE` on every batch endpoint while the fault is on, before any data is touched
- [x] `server/src/modules/dummy-orgatex/dummy-orgatex.controller.ts` - adds the status and consumption endpoints and applies the guard
- [x] `server/src/modules/dummy-orgatex/dummy-orgatex-sim.controller.ts` - training-only fault switch and postings read, tagged as training-only in Swagger
- [x] `server/src/modules/dummy-orgatex/dummy-orgatex.module.ts` - registers the new parts and joins the training reset
- [x] `server/src/modules/dummy-orgatex/dto/batch-status.dto.ts` - status request (only WEIGHING may be set)
- [x] `server/src/modules/dummy-orgatex/dto/consumption.dto.ts` - consumption request, line and receipt, plus the Idempotency-Key rule
- [x] `server/src/modules/dummy-orgatex/dto/training.dto.ts` - postings read and fault switch shapes

**Training reset**
- [x] `server/src/modules/training-sim/training-reset.registry.ts` - the list of modules that take part in a reset
- [x] `server/src/modules/training-sim/training-sim.controller.ts` - `POST /api/_sim/reset`
- [x] `server/src/modules/training-sim/training-sim.module.ts` - the module

**Gateway**
- [x] `server/src/modules/orgatex-gateway/orgatex.gateway.ts` - adds `setBatchWeighing`, `postConsumption` and their types
- [x] `server/src/modules/orgatex-gateway/dummy-orgatex.adapter.ts` - POST support, the Idempotency-Key header, business-error pass-through, receipt check

**Shared and wiring**
- [x] `server/src/shared/errors/domain-error.ts` - adds `BATCH_NOT_RELEASED`, `BATCH_ALREADY_WEIGHED` and `IDEMPOTENCY_CONFLICT` (all 409)
- [x] `server/src/shared/errors/validation.ts` - validation errors in nested request fields now name the full path, such as `lines.0.actualMg`
- [x] `server/src/app.module.ts` - imports the training sim module

**Tests**
- [x] `server/test/dummy-orgatex-write.api.spec.ts` - new: status, consumption, idempotency and postings read
- [x] `server/test/dummy-orgatex-sim.api.spec.ts` - new: fault switch, reset, Swagger tags
- [x] `server/test/orgatex-gateway.api.spec.ts` - extended: the write side and the fault through the real gateway
- [x] `server/test/architecture.spec.ts` - extended: covers the new `orgatex` tables; production code never mentions `_sim`; only dummy modules join the reset
- [x] `server/test/test-db.ts` - shared Prisma helper on the test database and a postings counter for database assertions
- [x] `server/src/modules/dummy-orgatex/application/dummy-orgatex.service.spec.ts` - extended: status rules, idempotency paths, body hash
- [x] `server/src/modules/orgatex-gateway/dummy-orgatex.adapter.spec.ts` - extended: POST calls and error mapping
- [x] `server/test/dummy-orgatex.api.spec.ts`, `server/test/seed-scenario.spec.ts` - import path of the moved seed loader

**Evidence and docs**
- [x] `evidence/STEP-16-api-contract.txt` - the full Dummy OrgaTEX contract from Swagger and a live curl run of every new behaviour against the dev server
- [x] `README.md` - training-only controls and the new module

### Key Decisions

- **U-06 settled:** a separate training call sets WEIGHING; the consumption post still sets WEIGHED itself (plan decision 1).
- **Idempotency in the database:** the unique (batch, key) rule and the stored receipt survive a restart. *(Corrected in the Test stage: the Implement-stage concurrency test did not really overlap requests. The Test stage found and fixed a wrong 409 on a truly concurrent replay; see test-walkthrough.md.)*
- **Status change and posting in one transaction:** the batch moves to WEIGHED only if it is still RELEASED or WEIGHING. Two different keys racing on one batch therefore can't both store a posting.
- **Fault as a guard:** a faulted dummy changes no data, and the `/api/_sim` controls keep working during the fault.
- **Business errors pass through the gateway:** WeighingMS sees, for example, `BATCH_NOT_RELEASED` rather than a generic outage. Only outages map to `ORGATEX_UNAVAILABLE`.

### Deviations from Plan

1. **Nested validation paths** (`validation.ts`): not listed in the plan. Without it, an error inside a consumption line was reported only as `lines` with no constraint text.
2. **Reset-registry rule in the architecture test:** an extra rule that only dummy modules may join the training reset.
3. **Shared test database helper:** `test-db.ts` now exposes a general helper and a postings counter for the database assertions the story asks for.

Everything else matches the plan.

### Dependencies Added

- None. The body hash uses Node's built-in `crypto`.

### Developer Notes

- `/api/_sim/reset` resets only OrgaTEX for now. Later dummy bolts (003–005) and the weighing session (bolt 007 or later) join it through the registry.
- The fault flag is in memory: restarting the server clears it.
- The dummy accepts any lines; it does not check them against the recipe (out of scope in the plan).
- After a schema change, run `npx prisma generate` in `server`; `prisma migrate dev` no longer does it in Prisma 7.
