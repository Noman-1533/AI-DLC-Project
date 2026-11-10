---
unit: 004-weighing-session
bolt: 007-weighing-session
stage: design
status: complete
updated: 2026-11-10T11:45:15Z
---

# Technical Design - Weighing Session (bolt 007 slice)

Turns the approved domain model (`ddd-01-domain-model.md`, decisions 1-6) into the NestJS module, API, tables and configuration for stories 001, 002, 003 and 013. Built on the standards (tech-stack, coding-standards, data-stack, api-conventions) and the conventions set by bolts 001-006.

## Architecture Pattern

**Modular monolith, one NestJS module per unit, light hexagonal layering inside** (coding-standards "File Organization"):

- `domain/` holds the aggregate and the two pure rules (scale selection, weight evaluation). It is plain TypeScript with no NestJS, Prisma or HTTP imports, so it can reach 100% branch coverage.
- `application/` holds the use cases. They reach other contexts only through ports: `ORGATEX_GATEWAY`, `SCALE_GATEWAY`, `SCANNER_GATEWAY`, `PRINTER_GATEWAY`, and the batch & recipe service of unit 003.
- `infrastructure/` holds the Prisma repositories and the operator-master loader.
- Controllers stay thin. Every rule is decided on the server, so the UI applies none (story 003 AC7).

New module: `server/src/modules/weighing/`.

## Layer Structure

```text
┌──────────────────────────────────────────────────────────────────────┐
│ Presentation  weighing.controller.ts (sessions, live, operators)     │
│               station-status.controller.ts · dto/                    │
├──────────────────────────────────────────────────────────────────────┤
│ Application   session.service.ts       start / resume / view         │
│               live-evaluation.service.ts  reading → evaluation       │
│               station-status.service.ts   5 checks, own timeouts     │
├──────────────────────────────────────────────────────────────────────┤
│ Domain        weighing-session.ts   aggregate, active component,     │
│                                     resume, operator change          │
│               scale-selection.ts    threshold rule, capacity check   │
│               weight-evaluation.ts  zone, remaining, bar, surplus,   │
│                                     canConfirm / blockedBy           │
├──────────────────────────────────────────────────────────────────────┤
│ Infrastructure session.repository.ts · operator.repository.ts ·      │
│               audit-event.repository.ts · operator-master.loader.ts  │
│   ↓ ports: StationBatchService (unit 003), ORGATEX / SCALE /         │
│            SCANNER / PRINTER gateways                                │
└──────────────────────────────────────────────────────────────────────┘
```

**Module wiring:** `WeighingModule` imports `BatchesModule` (which exports `StationBatchService`) and the four gateway modules.

**Architecture test (new rule):** `modules/weighing` imports no `dummy-*` module and no adapter, and uses no `orgatex` Prisma model. Its `domain/` imports nothing from `@nestjs`, Prisma or `generated/`.

## API Design

All endpoints are under the station prefix agreed in bolt 006 (`/api/station/...`). Weights are integer mg.

| Endpoint | Method | Request | Response |
|----------|--------|---------|----------|
| `/api/station/operators` | GET | - | `200 { items: [{ operatorId, name, shift, isDefault }] }` (story 001 AC1: the picker, default "R. Karim · Shift A") |
| `/api/station/sessions` | POST | `{ batchId, operatorId }` | `201` new session, or `200` resumed session: a **SessionView** (below). Errors: 404 BATCH_NOT_FOUND / OPERATOR_NOT_FOUND; 409 BATCH_NOT_RELEASED / BATCH_ALREADY_WEIGHED; 422 NO_SUITABLE_SCALE; 503 ORGATEX_UNAVAILABLE / SCALE_UNAVAILABLE |
| `/api/station/sessions/{sessionId}` | GET | - | `200` SessionView; 404 SESSION_NOT_FOUND |
| `/api/station/sessions/{sessionId}/live` | GET | - | `200` **LiveView** (below), polled ~10 Hz by the Weigh screen; 404 SESSION_NOT_FOUND; 409 SESSION_NOT_ACTIVE |
| `/api/station/status` | GET | - | `200 { scale3kg, scale32kg, scanner, printer, orgatex }`, each `{ state: online/offline/unknown, errorCode?, checkedAt }` (story 013) |

**SessionView**

```text
{ sessionId, batchId, status: ACTIVE|COMPLETE, isResume,
  batch: { batchId, orderNo, machine, shade },                    // top bar
  operator: { operatorId, name, shift },
  startedAt, activeSeq,
  components: [{ seq, dyestuffCode, name, uom, lotNo, containerId, tareMg,
                 targetMg, toleranceMg, minMg, maxMg,
                 scale: { scaleId, label, uom }, state: PENDING|ACTIVE|CONFIRMED }] }
```

**LiveView**

```text
{ sessionId, activeSeq,
  scale:   { scaleId, label, uom, capacityMg, online, errorCode? },
  reading: { weightMg, stable, at } | null,                       // null while offline
  evaluation: { zone: UNDER|NEAR|OK|OVER|null, remainingMg, barMaxMg, fillMg,
                targetMg, minMg, maxMg, surplusMg, canConfirm,
                blockedBy: SCALE_OFFLINE|OUT_OF_RANGE|UNDER_TOLERANCE|OVER_TOLERANCE|null } }
```

**Start flow** (`POST /sessions`; one call from the UI, NFR-2 ≤ 3 s):

1. Check the operator exists → else 404 `OPERATOR_NOT_FOUND`.
2. Find the batch's latest session:
   - **COMPLETE** → 409 `BATCH_ALREADY_WEIGHED` (story 001 AC5).
3. Call `StationBatchService.select(batchId)` (bolt 006). It refuses anything but RELEASED or WEIGHING, reads the batch and the station recipe, and sets the batch WEIGHING.
4. If an **ACTIVE** session exists → resume it:
   - same session, active seq from the stored components;
   - SESSION_RESUMED audit event;
   - OPERATOR_CHANGE as well if the operator differs, and the session takes the new operator.
5. Otherwise create the session in one transaction:
   - a scale for each line;
   - seq 1 ACTIVE, the others PENDING;
   - SESSION_STARTED audit event.
6. Two starts racing for the same batch:
   - the database's one-open-session-per-batch index makes the second insert fail;
   - the service then loads the winner and returns it as a resume;
   - result: one session, no `500`.

**Live flow:**

1. Load the session and its active component (DB).
2. Read the selected scale's current weight through `SCALE_GATEWAY.readWeight`.
3. Evaluate it against the component's target and tolerance.
4. If the scale is unavailable, the answer is still `200`:
   - `scale.online: false`, `reading: null`;
   - `canConfirm: false`, `blockedBy: SCALE_OFFLINE`.
   - The Weigh screen polls and must render "SCALE OFFLINE" as a defined state (D-13), not an error.

The other endpoints keep the standard error mapping.

## Data Persistence

New tables in schema `weighingms` (Prisma multi-schema; one migration).

| Table | Columns | Relationships |
|-------|---------|---------------|
| `operator` | `operator_id` text PK (e.g. `OP-01`), `name`, `shift`, `is_default` bool | Reference data, loaded by `npm run db:seed` from the scenario's `weighingms.operators` (decision 1 of the model: only R. Karim · Shift A) |
| `weighing_session` | `session_id` uuid PK, `batch_id` text, `operator_id` FK, `status` enum (ACTIVE / COMPLETE), `order_no`, `machine`, `shade` (header snapshot), `started_at` timestamptz, `completed_at` timestamptz null, `updated_at` | → operator. **Partial unique index** `(batch_id) WHERE status = 'ACTIVE'`, written as raw SQL in the migration (Prisma cannot declare it) - at most one open session per batch |
| `session_component` | `session_id` FK, `seq`, PK (`session_id`, `seq`); `dyestuff_code`, `name`, `uom`, `lot_no`, `container_id` null, `tare_mg` int null, `target_mg` int, `tolerance_mg` int, `scale_id`, `state` enum (PENDING / ACTIVE / CONFIRMED) | → weighing_session (cascade on session delete only for test cleanup; nothing in the app deletes) |
| `audit_event` | `event_id` uuid PK, `session_id` FK, `type` text (SESSION_STARTED, SESSION_RESUMED, OPERATOR_CHANGE), `operator_id`, `payload` jsonb, `at` timestamptz | → weighing_session. **Insert-only**: the repository exposes no update or delete (NFR-7) |

- **Quantities:** `Int` in mg (data-stack rule 1). Times are `timestamptz` in UTC.
- **Snapshot:** the recipe lines are copied into `session_component` at start (model decision 2), so the active seq is derived from the stored states, never stored twice.
- **Scenario:** gets `weighingms.operators: [{ operatorId: "OP-01", name: "R. Karim", shift: "Shift A", isDefault: true }]`, validated like the container master. Only one default is allowed.
- **Training reset (`POST /api/_sim/reset`)** does not touch WeighingMS tables. The reset registry is fed only by dummy modules (architecture rule). A demo starts from a clean slate with `npm run db:reset`. An ACTIVE session left behind by an OrgaTEX-only reset simply resumes on the next start: the batch is set WEIGHING again (decision 4 below).
- **Tests:** `weighingms_test`; a helper empties the session tables between API tests.

## Configuration

| Variable | Default | Use |
|----------|---------|-----|
| `SCALE_THRESHOLD_MG` | `2000000` | D-01 / NFR-15 scale-selection threshold; validated as a positive integer at boot |
| `STATION_STATUS_TIMEOUT_MS` | `1500` | Per-check timeout of the station status (story 013 AC3); keeps the whole call under ~2 s |

- **Scale ids:** fixed station constants: `scale-3kg` for targets at or under the threshold, `scale-32kg` above it (D-01 names exactly these two).
- **Labels and capacities:** come from `SCALE_GATEWAY.listScales()`, so they are not repeated in code.
- **Config files:** `.env.example` gets both variables with comments.

## Security Design

| Concern | Approach |
|---------|----------|
| Authentication | None - training only (tech-stack). The operator is chosen from the seeded list; no password. |
| Authorization | None in this bolt. The supervisor PIN arrives in bolt 012 and is never logged or returned. |
| Data Encryption | Not applicable (local training database); no credentials are stored or logged. |
| Input validation | `class-validator` DTOs: `batchId` and `operatorId` are non-empty strings ≤ 64 characters. `sessionId` must be a UUID (`ParseUUIDPipe`), so malformed ids get `400` before any DB access. |

## NFR Implementation

| Requirement | Design Approach |
|-------------|-----------------|
| **Performance** | Live view = one indexed DB read + one scale gateway call, well under the 100 ms polling budget. Start = a few OrgaTEX calls + one transaction, under the 3 s budget (NFR-2). |
| **Reliability (NFR-4)** | Every transition is committed before the response, so a restart resumes from the DB. Session, components and audit event are written in one transaction. |
| **Fixed point (NFR-6)** | All rules are integer comparisons: NEAR is tested as `weight × 10 ≥ target × 9`, and bar max is `round(target × 4 / 3)` done in integers. Percentages appear only in the UI. |
| **Immutability (NFR-7)** | Audit events are insert-only. Component state only moves forward (PENDING → ACTIVE → CONFIRMED in later bolts). |
| **Configurability (NFR-15)** | Threshold and status timeout come from env; scale labels and capacities from the gateway; operators from the seed. |
| **Status bounded time (013 AC3)** | All five checks run in parallel with `Promise.allSettled`, each wrapped in its own timeout. A rejection or timeout makes only that entry `offline` with the gateway's error code. |
| **Scalability** | Not a concern: one station, small tables (data-stack). |

## Error Handling

All errors go through `DomainError` and the global filter (`{ error: { code, message, details } }`).

| Error Type | Code | Response |
|------------|------|----------|
| Unknown operator | `OPERATOR_NOT_FOUND` (new) | 404, details `{ operatorId }` |
| Unknown session | `SESSION_NOT_FOUND` (new) | 404, details `{ sessionId }` |
| Live view on a session that is not ACTIVE | `SESSION_NOT_ACTIVE` (new) | 409, details `{ sessionId, status }` |
| Start on a batch whose session is COMPLETE | `BATCH_ALREADY_WEIGHED` (exists) | 409, details `{ batchId, sessionId }` |
| Batch not selectable | `BATCH_NOT_RELEASED` (exists, from bolt 006) | 409, details `{ batchId, status }` |
| Unknown batch | `BATCH_NOT_FOUND` (exists) | 404 |
| No scale can take the target | `NO_SUITABLE_SCALE` (new) | 422, details `{ seq, targetMg, scaleId, capacityMg }` |
| OrgaTEX / scale list unreachable at start | `ORGATEX_UNAVAILABLE` / `SCALE_UNAVAILABLE` (exist) | 503; nothing is written |
| Malformed body or session id | `VALIDATION_FAILED` | 400 |

**Logging:**
- **info:** session started or resumed, and operator changed, each with batch, session and operator.
- **warn:** a station-status check that failed or timed out.
- **debug:** live readings only (coding-standards).

## External Dependencies

| Service | Purpose | Integration |
|---------|---------|-------------|
| Batch & Recipe (`StationBatchService`, unit 003) | Selection (sets WEIGHING) and the station recipe with lots, containers, tares | In-process service (exported by `BatchesModule`) |
| `SCALE_GATEWAY` → Dummy scales | `listScales` (labels, capacities), `readWeight` (live), `getStatus` (strip) | DI port, HTTP adapter (SC-1) |
| `SCANNER_GATEWAY` → Dummy scanner | Scanner status for the strip | DI port, HTTP adapter |
| `PRINTER_GATEWAY` → Dummy printer | Printer status for the strip | DI port, HTTP adapter |
| `ORGATEX_GATEWAY` → Dummy OrgaTEX | Reachability for the strip: `listBatches(stationId)` used as the probe (no new port method) | DI port, HTTP adapter |

## Testing Approach (detailed in the Test stage)

- **Domain**, 100% branches:
  - scale selection at 2 000 000 / 2 000 100 mg, a configured threshold, and the capacity check;
  - evaluation with the mandatory Yellow RGB and Sodium Sulphate boundaries, near at 90%, tolerance 0, the rounding example 94 550 mg, negative and over-capacity readings, remaining, bar and fill;
  - aggregate creation, resume position, operator change.
- **Application**, with mocked ports:
  - start, resume and the race;
  - COMPLETE refused;
  - live with the scale offline;
  - station status for each single fault and for a hanging check.
- **API** (Supertest, served test app):
  - operators;
  - start B-24187 → Blue RSPL active on `scale-3kg`;
  - resume, including after closing and recreating the app (NFR-4);
  - resume at seq 3 with seqs 1-2 set CONFIRMED in the DB (model decision 5);
  - a different operator → OPERATOR_CHANGE;
  - live evaluation driven by `/api/_sim/scales/.../set-weight` at the five Workbook values;
  - the switch to `scale-32kg` for Sodium Sulphate with seqs 1-3 set CONFIRMED;
  - station status under each fault switch.
- **Evidence** (Test stage):
  - `evidence/STEP-22-tolerance-tests.txt` (the boundary tests' verbose run);
  - a server-side scale-switch capture for Step 21.
  - The Step 21/22 screenshots come with the Weigh screen in bolt 009.

## Decisions for this design (for review at this checkpoint)

1. **One start call.** `POST /api/station/sessions { batchId, operatorId }` performs the selection itself, through bolt 006's `StationBatchService.select`, then creates or resumes the session. The UI makes one call when the operator touches a batch; `POST /api/station/batches/:id/select` stays available.
2. **Live view answers `200` with an offline state** while the selected scale is unavailable (`scale.online: false`, `canConfirm: false`, `blockedBy: SCALE_OFFLINE`) instead of `503`. A polled screen needs a defined "SCALE OFFLINE" state (D-13); every other endpoint keeps `503` for an unavailable device. → ADR candidate.
3. **One open session per batch enforced by the database**, with a partial unique index written as raw SQL in the migration. A racing second start becomes a resume. → ADR candidate (raw SQL alongside Prisma).
4. **The training reset leaves WeighingMS data alone** (reset registry is dummy-only); `npm run db:reset` gives a clean demo database.
5. **The OrgaTEX status probe is `listBatches(stationId)`.** No new method on the OrgaTEX port, and the Dummy OrgaTEX gets no new endpoint.
6. **Operators use text ids from the seed** (`OP-01`), like container ids, because they are reference data; sessions and audit events use UUIDs (data-stack rule 5).
7. **Config:** `SCALE_THRESHOLD_MG` (default 2 000 000) and `STATION_STATUS_TIMEOUT_MS` (default 1 500). The two scale ids are fixed station constants; their labels and capacities come from the scale gateway.
