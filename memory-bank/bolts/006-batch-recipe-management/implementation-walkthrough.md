---
stage: implement
bolt: 006-batch-recipe-management
created: 2026-11-10T11:12:00Z
---

## Implementation Walkthrough: batch-recipe-management (bolt 006)

### Summary

WeighingMS now has its own station API under `/api/station/...`. It lists this station's batch queue with selectable/resumable flags and the time of the fetch, selects a RELEASED batch (reading the batch and its recipe, then setting it WEIGHING; a WEIGHING batch is a resume), refuses every other status with `409 BATCH_NOT_RELEASED`, and returns the station recipe: each OrgaTEX component merged with its container and tare from a new WeighingMS container master. Everything OrgaTEX-related goes through `ORGATEX_GATEWAY`; nothing is cached, so an OrgaTEX outage is a `503`, never a stale queue. The Select-batch screen that uses this API follows in bolt 008.

### Structure Overview

- **Container master** (schema `weighingms`): `container` (id, tare in mg, scale class) and `container_assignment` (batch + recipe seq → container). It is loaded by `npm run db:seed` from the scenario's new `weighingms` section, so a tare changes by editing the seed and reseeding - no code change (NFR-15).
- **Batches module** (`modules/batches`): pure domain rules (flags, the start/resume/refuse decision, the recipe merge), a container repository and loader, an application service that orchestrates the gateway calls, and the station controller.

### Completed Work

**Schema and seed**
- [x] `server/prisma/schema.prisma` - `ScaleClass` enum, `Container`, `ContainerAssignment` in schema `weighingms`
- [x] `server/prisma/migrations/20261110110044_weighingms_containers/` - the migration
- [x] `server/prisma/seed/training-scenario.json` - `weighingms` section: C-09/C-11/C-12 (214 g, precision), D-03/D-05 (1 850 g, floor); B-24187 and B-24188 seq 1-5 assigned; B-24190/B-24191 none
- [x] `server/src/shared/training-scenario/training-scenario.ts` - types and validation (duplicate container, non-integer tare, bad scale class, duplicate assignment, unknown container)
- [x] `server/prisma/seed.ts` - loads the container master and logs the counts

**Batches module** (new)
- [x] `domain/station-batch.ts` - `stationFlags(status)`, `decideSelection(status)`
- [x] `domain/station-recipe.ts` - `mergeRecipe`: sorted by seq; no container → `containerId`/`tareMg` null, flag `CONTAINER_MISSING`
- [x] `infrastructure/container-master.loader.ts` - replaces the container master in one transaction
- [x] `infrastructure/container.repository.ts` - containers list; assignments of one batch by seq
- [x] `application/station-batch.service.ts` - queue, select, recipe, containers
- [x] `dto/station.dto.ts`, `station-batch.controller.ts` - `GET /api/station/batches`, `POST /api/station/batches/:batchId/select`, `GET /api/station/batches/:batchId/recipe`, `GET /api/station/containers` (Swagger tag "Station: batches")
- [x] `batches.module.ts`; `server/src/app.module.ts` imports it

**OrgaTEX gateway**
- [x] `server/src/modules/orgatex-gateway/dummy-orgatex.adapter.ts` - one debug log line per call (`GET /batches/B-24187 -> 200`); see Deviations

**Tests**
- [x] `domain/station-batch.spec.ts`, `domain/station-recipe.spec.ts` - new: flags and decision for every status; merge, missing containers, ordering, empty recipe
- [x] `application/station-batch.service.spec.ts` - new (mocked gateway): call order batch → recipe → WEIGHING, resume, refusals call nothing else, recipe failure stops before the status change, `BATCH_ALREADY_WEIGHED` → `BATCH_NOT_RELEASED` (WEIGHED), pass-through errors, no caching
- [x] `server/test/station-batches.api.spec.ts` - new (17 tests through the real Dummy OrgaTEX over HTTP): queue values and flags, `receivedAt`, outage → 503; select, queue shows WEIGHING, resume, QUEUED and WEIGHED → 409, unknown → 404, outage leaves RELEASED, under 3 s (NFR-2); recipe equals the scenario table, `CONTAINER_MISSING` for B-24190, changed tare shows after reseed (NFR-15), containers list; Swagger lists exactly the four station routes, none edits a recipe (C-01)
- [x] `server/test/seed-scenario.spec.ts` - container master validation and assignment checks
- [x] `server/test/architecture.spec.ts` - batches imports only the OrgaTEX gateway port/module, never a dummy or adapter, and never touches the `orgatex` Prisma models
- [x] `server/test/test-app.ts` - `createServedTestApp()`: the app listens on a free port and the four HTTP adapters point at it
- [x] `server/test/test-db.ts` - `seedContainerMaster(scenario?)`

**Evidence and docs**
- [x] `evidence/STEP-19-station-api.txt` - live run of the station API against the dev server, with the `/api/batches…` calls the server made for each request
- [x] `evidence/STEP-17-dummy-data.json` - refreshed copy of the scenario (now includes the `weighingms` section)
- [x] `README.md` - the batches module and the container master in the seed
- [x] `memory-bank/standards/api-conventions.md` - the `/api/station/...` prefix

### Key Decisions

- **Plan decisions 1-6 applied as approved:** `/api/station/...` prefix; selection returns `{ batch, isResume, recipe }` and reads the recipe before setting WEIGHING; container master loaded by `db:seed`, not by the training reset; assignments only for B-24187/B-24188; station id stays `STATION_ID`; WEIGHED and CANCELLED are also `409` with the status in `details`.
- **A batch weighed elsewhere between the read and the status change** (`BATCH_ALREADY_WEIGHED` from OrgaTEX) is reported as `BATCH_NOT_RELEASED` with status `WEIGHED`, so the station sees one refusal shape.

### Deviations from Plan

1. **Refusal before the recipe read.** The plan's order is batch → recipe → WEIGHING. For a non-RELEASED, non-WEIGHING batch the service refuses straight after the batch read and does not fetch the recipe (nothing would use it). RELEASED and WEIGHING follow the plan's order.
2. **Debug line in `DummyOrgatexAdapter`.** The dev server logged nothing for successful gateway calls, so the evidence could not show the `/api/batches…` calls behind each station request (plan decision 1). One `debug` line per call (method, path, status) was added; no payloads or credentials are logged.
3. **`createServedTestApp` test helper.** `.env` points the adapters at `http://localhost:3000/api`; without the helper, API tests going through a gateway would hit the dev server and the dev database. The helper serves the test app on a free port and points every adapter at it.

### Dependencies Added

- None.

### Developer Notes

- Results: `npm run check` passes (format, lint, typecheck; 404 server tests in 27 suites, 2 client tests). The batches domain has 100% branch coverage; overall 99.79% lines.
- The selection writes nothing to the WeighingMS database; the queue and the recipe are read fresh from OrgaTEX on every request.
