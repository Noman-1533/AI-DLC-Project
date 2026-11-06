---
stage: plan
bolt: 002-orgatex-integration
created: 2026-11-05T12:34:25Z
---

## Implementation Plan: orgatex-integration (bolt 002)

### Objective

Complete the Dummy OrgaTEX training contract (Workbook Step 16, OrgaTEX part):

- the batch status change to WEIGHING (settles U-06);
- `POST /api/batches/:batchId/consumption`, which needs an `Idempotency-Key` and stores each posting exactly once;
- a training read of stored postings;
- the OrgaTEX fault switch;
- the scenario reset.

WeighingMS reaches the new write operations only through `ORGATEX_GATEWAY`. This is a training contract and makes no claim about the real OrgaTEX interface (A-02).

### Stories in scope

- **002-accept-consumption-write-back** (Must): FR-17, FR-2 AC5, DB-1, NFR-5, IR-05/06/08, U-06
- **003-simulate-orgatex-outage-and-reset** (Must): DB-6 (OrgaTEX), DB-2 (reset), D-13

---

### 1. What will change?

1. **Batch status → WEIGHING (U-06 decision, see "Decisions to approve")**
   - New endpoint `POST /api/batches/:batchId/status` with body `{ "status": "WEIGHING" }`. It returns 200 with the updated batch header.
   - RELEASED → WEIGHING. A batch that is already WEIGHING returns 200 unchanged, so a resumed session can call it again safely.
   - QUEUED or CANCELLED → `409 BATCH_NOT_RELEASED`. WEIGHED → `409 BATCH_ALREADY_WEIGHED`.
   - Any status value other than `WEIGHING` → `400 VALIDATION_FAILED`. WEIGHED is reached only through consumption.
2. **Consumption write-back**
   - New endpoint `POST /api/batches/:batchId/consumption`; the `Idempotency-Key` header is mandatory.
   - **Body:** `sessionId`, `operator`, `completedAt` (ISO 8601) and `lines[]`. Each line has `seq`, `dyestuffCode`, `lotNo`, `targetMg`, `actualMg`, `uom` (g|kg), `scaleId` and `result` (`IN_TOLERANCE` | `OVERRIDDEN`). Quantities are integer mg; there must be at least one line and each `seq` must be unique.
   - **Success:** the posting and its lines are stored and the batch becomes WEIGHED, all in one transaction. The response is 200 with the receipt `{ postingId, batchId, receivedAt }`.
   - **Replay with the same key and body:** returns the original receipt unchanged; no second posting is stored.
   - **Same key, different body:** `409 IDEMPOTENCY_CONFLICT`; nothing is stored.
   - **Missing or malformed key:** `400 VALIDATION_FAILED`.
   - **Unknown batch:** `404 BATCH_NOT_FOUND`.
   - **QUEUED or CANCELLED batch:** `409 BATCH_NOT_RELEASED`.
   - **Already WEIGHED batch posted with a new key:** `409 BATCH_ALREADY_WEIGHED`.
   - **Accepted states:** RELEASED or WEIGHING. Requiring WEIGHING would block write-back whenever the best-effort status call had failed (system-context: "best effort; weighing may continue").
3. **Training read of postings (WB-26 evidence):** `GET /api/_sim/orgatex/postings?batchId=…` returns `{ items: [posting with lines] }`.
4. **Fault switch**
   - `POST /api/_sim/orgatex/fault` with `{ "unavailable": true|false }`, and `GET /api/_sim/orgatex/fault` to read the current state.
   - While the fault is on, every `/api/batches…` endpoint returns `503 ORGATEX_UNAVAILABLE` and no data is touched. The `/api/_sim` endpoints keep working.
   - The fault state is held in memory, as the story's technical note says.
5. **Training reset:** `POST /api/_sim/reset` reloads the single scenario JSON, deletes all postings and clears the OrgaTEX fault. Later bolts register their own reset steps, for example clearing WeighingMS sessions in 004.
6. **Gateway**
   - `OrgatexGateway` gains `setBatchWeighing(batchId)` and `postConsumption(batchId, idempotencyKey, payload)`.
   - `DummyOrgatexAdapter` calls the HTTP contract.
   - **Error mapping:** 400, 404 and 409 re-raise the dummy's own error code (for example `BATCH_NOT_RELEASED`). 5xx responses, network errors, timeouts and malformed bodies become `ORGATEX_UNAVAILABLE`.
7. **Seed loader moves into `src`** so the running server can reuse it for the reset. The current folder is outside the build's `rootDir`. `prisma/seed.ts` and the tests import it from the new place, and the JSON file stays where it is.

### 2. Which files will be created or modified?

**Prisma**

| File | Change |
|---|---|
| `server/prisma/schema.prisma` | Add `OrgatexConsumptionPosting` (`orgatex.consumption_posting`: postingId uuid PK, batchId FK cascade, idempotencyKey, requestHash, sessionId, operator, completedAt, receivedAt; **unique (batchId, idempotencyKey)**) and `OrgatexConsumptionLine` (`orgatex.consumption_line`: PK (postingId, seq), dyestuffCode, lotNo, targetMg, actualMg, uom, scaleId, result). Add enum `OrgatexLineResult` (IN_TOLERANCE, OVERRIDDEN). |
| `server/prisma/migrations/<ts>_orgatex_consumption/` | New migration |
| `server/prisma/seed.ts` | Import the loader from its new place |
| `server/prisma/seed/load-scenario.ts` | Moves to `src/modules/dummy-orgatex/infrastructure/scenario-loader.ts`; reset also clears postings |

**Dummy OrgaTEX module** (`server/src/modules/dummy-orgatex/`)

| File | Change |
|---|---|
| `dto/batch-status.dto.ts` | New: status request DTO |
| `dto/consumption.dto.ts` | New: request, line and receipt DTOs |
| `dto/posting.dto.ts` | New: training read DTOs |
| `infrastructure/orgatex.repository.ts` | Add status update, posting lookup by key, transactional insert + WEIGHED, list postings |
| `infrastructure/scenario-loader.ts` | Moved seed loader (see above) |
| `application/dummy-orgatex.service.ts` | Add `setStatus`, `postConsumption` (key, body hash, state rules), `listPostings`, `reset` |
| `application/orgatex-fault.state.ts` | New: in-memory fault flag |
| `orgatex-available.guard.ts` | New: returns 503 `ORGATEX_UNAVAILABLE` on `/api/batches…` while the fault is on |
| `dummy-orgatex.controller.ts` | Add the two POST endpoints and apply the guard |
| `dummy-orgatex-sim.controller.ts` | New: `/api/_sim/orgatex/fault` and `/postings`, tagged "training-only" in Swagger |
| `dummy-orgatex.module.ts` | Register the new providers |

**Gateway** (`server/src/modules/orgatex-gateway/`)

| File | Change |
|---|---|
| `orgatex.gateway.ts` | Add `setBatchWeighing`, `postConsumption` and their types |
| `dummy-orgatex.adapter.ts` | POST calls, header, 4xx code pass-through |

**Training reset** (`server/src/modules/training-sim/`)

| File | Change |
|---|---|
| `training-reset.registry.ts` | New: the list of reset participants |
| `training-sim.controller.ts` | New: `POST /api/_sim/reset` |
| `training-sim.module.ts` | New module |

**Shared and wiring**

| File | Change |
|---|---|
| `server/src/shared/errors/domain-error.ts` | Add `BATCH_NOT_RELEASED` 409, `BATCH_ALREADY_WEIGHED` 409, `IDEMPOTENCY_CONFLICT` 409 |
| `server/src/app.module.ts` | Import `TrainingSimModule` |

**Tests**

| File | Change |
|---|---|
| `server/test/dummy-orgatex-write.api.spec.ts` | New (story 002 ACs) |
| `server/test/dummy-orgatex-sim.api.spec.ts` | New (story 003 ACs) |
| `server/test/orgatex-gateway.api.spec.ts` | Extend for the two new gateway calls and the fault |
| `server/test/architecture.spec.ts` | Add the `/api/_sim` rule |
| `server/test/test-db.ts`, `server/test/seed-scenario.spec.ts` | Import paths |
| `server/src/modules/orgatex-gateway/dummy-orgatex.adapter.spec.ts` | Extend |
| `server/src/modules/dummy-orgatex/application/dummy-orgatex.service.spec.ts` | Extend: state rules, body hash |

**Evidence and docs**

| File | Change |
|---|---|
| `evidence/STEP-16-api-contract.txt` | New: the full Dummy OrgaTEX contract from `/api/docs-json`, plus curl output for status, consumption, replay, fault and reset |
| `README.md` | Add the training endpoints |

No client files change in this bolt.

### 3. Which requirements and stories are being implemented?

| Story / AC | Delivered by |
|---|---|
| **002** AC1: RELEASED → WEIGHING via the gateway, visible in `GET /api/batches` | `POST …/status`, `setBatchWeighing` |
| **002** AC2: 5-line body + key → 200 receipt, stored, batch WEIGHED | `POST …/consumption` |
| **002** AC3: replay with the same key → original receipt, one posting | Unique (batchId, key) + stored receipt |
| **002** AC4: no key → 400 `VALIDATION_FAILED` | Header validation |
| **002** AC5: stored posting readable (WB-26) | `GET /api/_sim/orgatex/postings` |
| **002** edge cases: same key + different body → 409 `IDEMPOTENCY_CONFLICT`; QUEUED → 409 `BATCH_NOT_RELEASED` | Body hash, state rule |
| **003** AC1: fault on → every OrgaTEX endpoint 503, gateway raises `ORGATEX_UNAVAILABLE` | Fault state + guard |
| **003** AC2: fault off → endpoints work, data intact | Same |
| **003** AC3: reset → B-24187 RELEASED, no postings | `POST /api/_sim/reset` |
| **003** AC4: production code never calls `/api/_sim` | Architecture test |
| U-06 | Settled by Decision 1 below; recorded in the walkthrough and the requirements open-items table |

### 4. Which APIs are involved?

| Method | Path | Kind | Result |
|---|---|---|---|
| POST | `/api/batches/:batchId/status` | Training contract (new, U-06) | 200 Batch · 400 · 404 · 409 · 503 |
| POST | `/api/batches/:batchId/consumption` | Training contract (WB-16) | 200 receipt · 400 · 404 · 409 · 503 |
| GET | `/api/batches`, `/:batchId`, `/:batchId/recipe` | Existing | Now also 503 while the fault is on |
| GET | `/api/_sim/orgatex/postings` | Training-only | 200 `{ items }` |
| GET / POST | `/api/_sim/orgatex/fault` | Training-only | 200 `{ unavailable }` |
| POST | `/api/_sim/reset` | Training-only | 200 `{ reset: ["orgatex"] }` |

All errors use the standard `{ error: { code, message, details } }` body, and every endpoint is documented in Swagger.

### 5. How will this be tested?

| Level | What |
|---|---|
| **Supertest: write side** (`weighingms_test`) | Status: RELEASED → WEIGHING shown in the queue; repeat call → 200; QUEUED → 409; WEIGHED → 409; bad value → 400; unknown → 404. Consumption: 200 receipt and batch WEIGHED; replay → identical body and **exactly one posting row** (DB assertion); no key → 400; same key + different body → 409 and nothing stored; QUEUED → 409; unknown → 404; invalid line (fractional mg, duplicate seq, bad result) → 400. |
| **Supertest: training** | Fault on → 503 on all five `/api/batches…` endpoints; fault off → 200 with data intact; reset after a posting → B-24187 RELEASED, no postings, fault cleared; postings read returns the lines. |
| **Gateway over HTTP** | `setBatchWeighing` and `postConsumption` against the running app; replay through the gateway returns the same receipt; fault on → `ORGATEX_UNAVAILABLE`; 409 codes passed through. |
| **Unit** | Adapter: header sent, error mapping. Service: state rules, body hash stable regardless of key order. |
| **Architecture** | No file outside `dummy-*` and `training-sim` mentions `/_sim`; the gateway never calls `_sim`. |
| **Gate** | `npm run check` green. |
| **Evidence** | `evidence/STEP-16-api-contract.txt`, plus a Swagger screenshot (`STEP-16`) for you to take. |

---

### Dependencies

- **Bolt 001** (complete): schema, seed, read endpoints, gateway, error filter.
- **Node `crypto`** (built in) for the request-body hash.
- **No new npm packages.**

### Technical approach (key decisions in this bolt)

- **Idempotency in the database, not in memory.** The unique (batchId, idempotencyKey) constraint and the stored receipt survive a server restart. If two requests with the same key race, the losing insert gets a unique-constraint error; it then re-reads the posting and returns its receipt, or a 409 if the body differs.
- **Body hash.** SHA-256 of the canonical JSON body (sorted keys) decides "same request" versus "conflict".
- **Fault as a guard.** The guard rejects before any service code runs, so a faulted dummy changes no data.
- **Reset registry.** `/api/_sim/reset` calls each registered participant. This bolt registers only OrgaTEX; the weighing session joins in bolt 004 (story 003 edge case).
- **Key format.** 1–128 visible ASCII characters. The idempotency rule applies per batch, as the story's technical note specifies.

### Decisions to approve (raised by this plan)

1. **U-06, the WEIGHING mechanism:** a separate training call, `POST /api/batches/:batchId/status` `{ "status": "WEIGHING" }`. Consumption still sets WEIGHED itself, matching the requirements' training note on U-06. The alternative, setting WEIGHING as a side effect of `GET`, was rejected because a read should not change state.
2. **New error codes:** `BATCH_ALREADY_WEIGHED` (409) and `IDEMPOTENCY_CONFLICT` (409, named in the story). `BATCH_NOT_RELEASED` already exists in the standards.
3. **Line `result` values:** `IN_TOLERANCE` | `OVERRIDDEN`, taken from the weighing-session stories.
4. **Consumption accepted from RELEASED or WEIGHING,** not only WEIGHING (see section 1, item 2).

### Out of scope (later bolts)

- When to post, PENDING / Retry, and WRITE_BACK audit events (bolt 014).
- Selecting a batch in WeighingMS, which calls `setBatchWeighing` (bolt 006).
- Checking lines against the recipe, which is not required by the stories.
- The simulation panel UI (bolt 009); clearing weighing sessions on reset (bolt 004 / 007).
- Scale, Scanner and Printer dummies: bolts 003, 004 and 005, the rest of Workbook Step 16.

### Acceptance criteria (for this bolt)

- [ ] `POST /api/batches/B-24187/status {"status":"WEIGHING"}` → 200, and `GET /api/batches` shows WEIGHING
- [ ] `POST /api/batches/B-24187/consumption` with 5 lines and a key → 200 receipt; batch WEIGHED; one posting stored
- [ ] A replay returns the identical receipt with still one posting; no key → 400; same key + different body → 409 `IDEMPOTENCY_CONFLICT`; QUEUED → 409 `BATCH_NOT_RELEASED`; unknown → 404
- [ ] The training read returns the stored lines
- [ ] Fault on → every `/api/batches…` endpoint returns 503 `ORGATEX_UNAVAILABLE` and the gateway raises it; fault off → data intact
- [ ] `POST /api/_sim/reset` → seed restored, no postings, fault cleared
- [ ] The architecture test proves production-path code never calls `/api/_sim`
- [ ] Swagger documents every new endpoint; the `_sim` endpoints are marked training-only
- [ ] `npm run check` green; server coverage ≥ 80%
