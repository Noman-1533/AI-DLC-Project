---
stage: plan
bolt: 006-batch-recipe-management
created: 2026-11-10T10:58:50Z
---

## Implementation Plan: batch-recipe-management (bolt 006)

### Objective

The server side of Workbook Step 19 (Connect Batch Selection). WeighingMS gets its own **station API** for the Select-batch screen:

- the station batch queue with `isSelectable` / `isResumable` and `receivedAt`;
- batch selection (RELEASED only, or WEIGHING to resume), which sets WEIGHING through `ORGATEX_GATEWAY`;
- the station recipe: the OrgaTEX recipe merged with each component's container and tare from a new WeighingMS **container master**.

All batch and recipe data comes from the Dummy OrgaTEX through `ORGATEX_GATEWAY`, so nothing is hard-coded. The containers are WeighingMS's own data (D-10), seeded from the single scenario file. The Select-batch screen itself is bolt 008.

### Stories in scope

- **001-view-station-batch-queue** (Must): FR-1, D-04, A-01, Rule 5
- **002-select-released-batch** (Must): FR-2, D-04, BR-02, BR-03, A-01, A-10
- **003-load-recipe-with-lot-and-container** (Must): FR-3, FR-5, FR-6, D-02, D-10, D-11, NFR-2, NFR-15, C-01

---

### 1. What will change?

1. **New module `modules/batches`** (the name the unit brief suggests), layered like the coding standards ask:
   - **domain** (pure functions, no NestJS or Prisma): the status → flags rule, the selection rule, and the recipe + container merge;
   - **application**: `StationBatchService`, which uses `ORGATEX_GATEWAY`, the container repository, `AppConfig` (station id) and `CLOCK`;
   - **infrastructure**: a Prisma repository for the container master;
   - **controller** and DTOs, under the station API prefix (decision 1).
2. **Station queue** `GET /api/station/batches`
   - Calls `listBatches(STATION_ID)` and maps each batch to the station view: batch, order, machine, fabric, shade, component count and status, plus `isSelectable` (RELEASED) and `isResumable` (WEIGHING). QUEUED, WEIGHED and CANCELLED get neither.
   - Answers `{ stationId, receivedAt, items }`. `receivedAt` is the server time of this successful fetch, for "Queue received from OrgaTEX at hh:mm".
   - Nothing is cached: every request reads OrgaTEX again. If OrgaTEX is down the answer is `503 ORGATEX_UNAVAILABLE`, never old data. An empty queue is `items: []`.
3. **Selection** `POST /api/station/batches/:batchId/select`
   - Reads the batch, then the recipe, then:
     - RELEASED → `setBatchWeighing`, then answers with status WEIGHING and `isResume: false`;
     - WEIGHING → no status change, `isResume: true` (resume; also makes a quick second selection harmless);
     - QUEUED, WEIGHED, CANCELLED → `409 BATCH_NOT_RELEASED` "Batch not released", with nothing changed.
   - An unknown id (e.g. a mis-scan) → `404 BATCH_NOT_FOUND`; OrgaTEX down → `503 ORGATEX_UNAVAILABLE`.
   - The recipe is read **before** the status changes, so a batch is never set WEIGHING when its recipe can't be loaded.
   - The answer is `{ batch, isResume, recipe }`: the top-bar header (`BATCH · ORDER · MACHINE`) and the station recipe in one round trip, which keeps the Weigh screen within 3 s (NFR-2).
   - Touch and scan use the same endpoint; a scan only supplies the id (story technical note).
   - Starting a weighing session is not part of this bolt: it is story 004/001 in bolt 007.
4. **Station recipe** `GET /api/station/batches/:batchId/recipe`
   - Answers `{ batchId, shade, componentCount, items }`. Each line: seq, dyestuff code, name, colour, `targetMg`, `toleranceMg`, uom, `lotNo` (from OrgaTEX, D-10), `containerId` and `tareMg` (from the container master).
   - A component with no container assigned still loads, with `containerId: null`, `tareMg: null` and the flag `CONTAINER_MISSING` (story edge case). Blocking Confirm for it is bolt 007's job.
   - Read-only: WeighingMS has no endpoint that changes a recipe (C-01).
5. **Container master** (schema `weighingms`, the first WeighingMS-owned tables)
   - `container`: id, tare (mg) and class.
   - `container_assignment`: which container each recipe component (batch + seq) is weighed into.
   - Both come from a new `weighingms` section of the training scenario file and are loaded by `npm run db:seed` (decision 3). Changing a tare in the file and re-seeding changes it in the recipe with no code change (NFR-15).
   - `GET /api/station/containers` lists the master (unit brief operation `listContainers`).

### 2. Which files will be created or modified?

**Data**

| File | Change |
|---|---|
| `server/prisma/schema.prisma` | Add `Container` and `ContainerAssignment` in schema `weighingms` |
| `server/prisma/migrations/<timestamp>_weighingms_containers/` | New migration |
| `server/prisma/seed/training-scenario.json` | Add `weighingms.containers` and `weighingms.containerAssignments` (decision 4) |
| `server/src/shared/training-scenario/training-scenario.ts` | Types and checks for the new section (unknown container, duplicate assignment, tare in integer mg) |
| `server/prisma/seed.ts` | Also load the container master |
| `evidence/STEP-17-dummy-data.json` | Refreshed copy of the scenario file |

**Batches module** (`server/src/modules/batches/`, new)

| File | Change |
|---|---|
| `domain/station-batch.ts` | Status → flags; selection rule (select, resume or refuse) |
| `domain/station-recipe.ts` | Merge OrgaTEX recipe lines with container assignments |
| `application/station-batch.service.ts` | Queue, select, recipe, containers |
| `infrastructure/container.repository.ts` | Prisma reads of the master |
| `infrastructure/container-master.loader.ts` | Writes the master from the scenario (used by the seed) |
| `station-batch.controller.ts` | The four station endpoints |
| `dto/station.dto.ts` | Queue, batch, selection result, recipe, container |
| `batches.module.ts` | Wiring; imports `OrgatexGatewayModule` |
| `server/src/app.module.ts` | Import `BatchesModule` |

**Tests**

| File | Change |
|---|---|
| `src/modules/batches/domain/*.spec.ts` | Every status for flags and selection; merge with and without containers (100% branches) |
| `src/modules/batches/application/station-batch.service.spec.ts` | Mocked `OrgatexGateway`: call order, no status change on refusal or resume, recipe read before the status change, errors passed through |
| `test/station-batches.api.spec.ts` | Supertest through the real Dummy OrgaTEX: queue, select 200 / 409 / 404 / 503, resume, queue shows WEIGHING after selection, recipe equals the scenario table, `CONTAINER_MISSING`, NFR-2 timing, no recipe-editing route, Swagger |
| `test/container-master.spec.ts` | Loading the master from a changed scenario changes the tare (NFR-15) |
| `test/seed-scenario.spec.ts` | Validation of the new scenario section |
| `test/architecture.spec.ts` | `modules/batches` reaches OrgaTEX only through `ORGATEX_GATEWAY` (never the dummy or the `orgatex` schema) |

**Evidence and docs**

| File | Change |
|---|---|
| `evidence/STEP-19-station-api.txt` | Live run of the station API, with the server's gateway calls to `/api/batches…` |
| `README.md` | Station API and the `batches` module |
| `memory-bank/standards/api-conventions.md` | Record the `/api/station` prefix |

No client files change.

### 3. Which requirements and stories are being implemented?

| Story / AC | Delivered by |
|---|---|
| **001** AC1: queue returns the 4 seeded batches with batch, order, machine, fabric, shade, count, status | Station queue |
| **001** AC2: RELEASED → `isSelectable`, WEIGHING → `isResumable`, others neither | Domain flags |
| **001** AC3: `receivedAt` | Station queue |
| **001** AC4: OrgaTEX down → 503, no stale data | No cache; gateway error passed through |
| **001** edge: empty queue → `{ items: [] }` | Mapping (tested with a mocked gateway) |
| **002** AC1: B-24187 → batch and recipe read, set WEIGHING, header returned | Selection |
| **002** AC2: B-24190 QUEUED → 409, no change | Selection rule |
| **002** AC3: unknown id → 404 | Gateway `BATCH_NOT_FOUND` |
| **002** AC4: WEIGHING → resume, no status change | Selection rule |
| **002** AC5: queue then shows WEIGHING | No cache |
| **002** edges: WEIGHED → 409; two quick selections → second is a resume | Selection rule |
| **003** AC1-AC3: 5 lines matching the scenario table with lot, container and tare; shade and count | Station recipe + container master |
| **003** AC4: container changed in the seed → tare changes without code | Seeded master |
| **003** AC5: recipe within 3 s | One-round-trip selection; timing test |
| **003** AC6: no recipe-editing endpoint | Only GET on the recipe; route test |
| **003** edge: no container → loads, `CONTAINER_MISSING` | Merge |

### 4. Which APIs are involved?

| Method | Path | Kind | Result |
|---|---|---|---|
| GET | `/api/station/batches` | WeighingMS station API | 200 `{ stationId, receivedAt, items }` · 503 |
| POST | `/api/station/batches/:batchId/select` | WeighingMS station API | 200 `{ batch, isResume, recipe }` · 404 · 409 · 503 |
| GET | `/api/station/batches/:batchId/recipe` | WeighingMS station API | 200 `{ batchId, shade, componentCount, items }` · 404 · 503 |
| GET | `/api/station/containers` | WeighingMS station API | 200 `{ items }` |
| GET / POST | `/api/batches…` | Dummy OrgaTEX (existing) | Called only by `DummyOrgatexAdapter` |

### 5. How will this be tested?

| Level | What |
|---|---|
| **Unit: domain** | Flags for all 5 statuses; selection rule for all 5 statuses; merge: all assigned, one missing, none assigned, lines kept in seq order |
| **Unit: service** (mocked gateway, fake clock) | Queue maps and stamps `receivedAt`; empty queue; select calls batch → recipe → set WEIGHING; resume and refusal never call `setBatchWeighing`; a recipe failure stops before the status change; 404 / 503 passed through |
| **Supertest** (real Dummy OrgaTEX over HTTP, test database) | Queue with the 4 batches and flags; select B-24187 → WEIGHING, header and recipe; queue then shows WEIGHING; select again → resume; B-24190 → 409; unknown → 404; OrgaTEX fault → 503 on queue, select and recipe; recipe equals the scenario table incl. C-09 … D-05 and tares; B-24190 recipe flags `CONTAINER_MISSING`; select + recipe under 3 s; no PUT/PATCH/DELETE/POST on the recipe; Swagger |
| **Container master** | Loading a changed scenario changes the tare returned |
| **Architecture** | `batches` never imports the dummy or touches the `orgatex` schema |
| **Gate** | `npm run check` green; domain 100% branches |

---

### Dependencies

- **Bolts 001-002:** `ORGATEX_GATEWAY` with `listBatches`, `getBatch`, `getRecipe`, `setBatchWeighing`; the Dummy OrgaTEX and its training reset.
- **Bolt 001:** Prisma, the `weighingms` schema slot, the scenario file, `AppConfig.stationId`, `CLOCK`.
- **No new npm packages.**

### Technical approach

- **Rules live in the domain layer as pure functions**, so every status is tested without HTTP or a database.
- **OrgaTEX stays the source of truth.** WeighingMS stores only what it owns (containers) and changes only the WEIGHING status (C-01, C-02).

### Decisions to approve (raised by this plan)

1. **The screen talks to a WeighingMS station API under `/api/station/…`, not to `/api/batches` directly.** `/api/batches` is the Dummy OrgaTEX's own contract, and the approved system context (boundary B1) has the UI talk only to WeighingMS, which reaches OrgaTEX through `ORGATEX_GATEWAY`. The Workbook's calls still happen exactly as listed: the station API makes `GET /api/batches`, `GET /api/batches/B-24187` and `GET /api/batches/B-24187/recipe` through the gateway. For the Step 19 evidence, `STEP-19-network.png` (bolt 008) will show the browser's station calls, and the server log or evidence file will show the matching `/api/batches…` calls.
2. **Selection reads the recipe and returns it with the batch.** The story asks that selection reads both; doing it before the status change means a batch is never left WEIGHING when its recipe can't be read, and the Weigh screen gets everything in one call (NFR-2).
3. **The container master is seeded from the same scenario file,** in a new `weighingms` section, by `npm run db:seed`. It isn't part of the training reset, which only resets the dummies (an architecture rule); re-seeding applies a change.
4. **Container assignments per component (batch + seq):**
   - **B-24187:** C-09, C-11, C-12, D-03, D-05, as in the scenario table.
   - **B-24188:** the same five, because its recipe mirrors B-24187 (DB-2). It is also RELEASED, so it must be weighable.
   - **B-24190, B-24191 (QUEUED):** no assignment, so their recipes show `CONTAINER_MISSING`. The requirements name only these five containers; these batches can't be selected anyway, and they demonstrate the story's edge case. If you'd rather they had containers, tell me which.
   - Container class: `precision` for C-09/C-11/C-12 (214 g) and `floor` for D-03/D-05 (1.850 kg), matching the scale each is used on.
5. **Station configuration stays the existing `STATION_ID` setting.** The ticket header (also station configuration in the unit brief) is added with ticket composition in bolt 015, where it's used; no station table is created now.
6. **A WEIGHED or CANCELLED batch also gets `409 BATCH_NOT_RELEASED`** (story edge case), with the batch's current status in the error details so the UI can explain it.

### Out of scope (later bolts)

- Starting or resuming the weighing session, and resuming at the first unconfirmed component (FR-2 AC6): bolt 007 (story 004/001) and 010.
- The Select-batch screen, scan-to-select listener and toasts: bolt 008.
- Lot scanning (deferred, D-10); container scanning and identity (Q28-Q29 open).

### Acceptance criteria (for this bolt)

- [ ] `GET /api/station/batches` returns the 4 seeded batches with correct flags and `receivedAt`; 503 when OrgaTEX is down
- [ ] Selecting B-24187 sets WEIGHING and returns header + recipe; again → resume; B-24190 → 409; unknown → 404
- [ ] B-24187 recipe = scenario table incl. lots, containers C-09 … D-05 and tares; within 3 s
- [ ] Missing container → `CONTAINER_MISSING`; tare change in the seed reflected without code change
- [ ] No endpoint edits a recipe; `batches` reaches OrgaTEX only through the gateway (architecture test)
- [ ] Swagger documents the station API
- [ ] `npm run check` green; domain 100% branches; server coverage ≥ 80%
