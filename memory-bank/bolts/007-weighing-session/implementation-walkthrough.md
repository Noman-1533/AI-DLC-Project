---
stage: implement
bolt: 007-weighing-session
created: 2026-11-10T12:03:10Z
---

## Implementation Walkthrough: weighing-session (bolt 007)

### Summary

The core of the Weighing Session context is in place, built from the approved domain model, technical design and ADR-001 to ADR-003.

- **Start:** `POST /api/station/sessions` selects the batch (bolt 006) and starts a session: the recipe is copied in, each line gets its scale, seq 1 is ACTIVE. The same call resumes an ACTIVE session after a quit or a restart; a COMPLETE one is refused.
- **Live view:** `GET /api/station/sessions/{id}/live` turns the selected scale's latest reading into zone, still-to-weigh, bar, surplus and the confirm verdict, all in integer mg on the server. An offline scale is a state in the body (ADR-001).
- **Station status:** `GET /api/station/status` reports the five dependencies, each check with its own timeout.
- Confirm, re-tare, quit, overshoot handling, completion and write-back follow in bolts 010, 012 and 014.

### Structure Overview

New module `server/src/modules/weighing/`:

- `domain/` - pure rules, no NestJS, Prisma or generated-client imports (architecture test): `scale-selection.ts`, `weight-evaluation.ts`, `weighing-session.ts`.
- `application/` - `session.service.ts` (start/resume/get), `live-evaluation.service.ts`, `station-status.service.ts`, `scale-catalog.ts`, `session-view.ts`.
- `infrastructure/` - `session.repository.ts` (session, components and audit events), `operator.repository.ts`, `operator-master.loader.ts`.
- `weighing.controller.ts` (Swagger tag "Station: weighing"), `dto/weighing.dto.ts`, `weighing.module.ts`.

### Completed Work

**Schema and seed**

- [x] `server/prisma/schema.prisma` - `SessionStatus`, `ComponentState`; `Operator`, `WeighingSession` (header snapshot), `SessionComponent` (recipe snapshot + scale), `AuditEvent` (insert-only), all in schema `weighingms`
- [x] `server/prisma/migrations/20261110114832_weighingms_sessions/` - the tables plus the hand-written partial unique index `weighing_session_one_active_per_batch` (ADR-002)
- [x] `server/prisma/seed/training-scenario.json` - `weighingms.operators`: only OP-01 R. Karim · Shift A, the default
- [x] `server/src/shared/training-scenario/training-scenario.ts` - operator type and validation (duplicate id, missing name or shift, exactly one default)
- [x] `server/prisma/seed.ts` - loads the operators (upsert; never removes one a session refers to)

**Shared**

- [x] `server/src/shared/config/app-config.ts`, `.env.example` - `SCALE_THRESHOLD_MG` (2 000 000), `STATION_STATUS_TIMEOUT_MS` (1 500)
- [x] `server/src/shared/errors/domain-error.ts` - `OPERATOR_NOT_FOUND` 404, `SESSION_NOT_FOUND` 404, `SESSION_NOT_ACTIVE` 409, `NO_SUITABLE_SCALE` 422

**Weighing module** (new) - the files under Structure Overview; `server/src/app.module.ts` imports it.

**Tests**

- [x] `domain/weight-evaluation.spec.ts` - Workbook Step 22 values, Sodium Sulphate limits, NEAR at exactly 90%, tolerance 0, 94 550 mg, remaining, bar max rounding, fill cap, surplus, negative and over-capacity readings, container missing, offline
- [x] `domain/scale-selection.spec.ts` - the five components, 2 000 000 / 2 000 100 mg, a changed threshold, NO_SUITABLE_SCALE (capacity and missing scale)
- [x] `domain/weighing-session.spec.ts` - start/resume/refuse, new components, active component, resume at seq 3, strict-sequence guard, resume events and OPERATOR_CHANGE
- [x] `application/session.service.spec.ts`, `live-evaluation.service.spec.ts`, `station-status.service.spec.ts` - the race path, NO_SUITABLE_SCALE before any write, refusals before selection, scale-list caching, unknown scale, a hanging status check
- [x] `server/test/weighing-session.api.spec.ts` - through the real dummies:
  - operators; start B-24187; resume; resume at seq 3; resume after closing and recreating the app (NFR-4);
  - COMPLETE → 409; another operator → OPERATOR_CHANGE; two simultaneous starts → one session;
  - refusals write nothing; OrgaTEX down → 503; malformed bodies and ids;
  - live at the five Workbook weights on Yellow RGB; 60 g; the switch to scale-32kg for Sodium Sulphate; scale offline; SESSION_NOT_ACTIVE; under 100 ms per poll;
  - status for each fault and for a stale scale; Swagger
- [x] `server/test/weighing-session.db.spec.ts` - the partial unique index (ADR-002 guard)
- [x] `server/test/seed-scenario.spec.ts` - operator validation and the seeded operator
- [x] `server/test/architecture.spec.ts` - weighing reaches other contexts only through the gateway ports and `StationBatchService`; its domain is pure
- [x] `server/test/test-db.ts` - `resetWeighingSessions`, `addTestOperator`, `confirmComponents`, `setSessionStatus`, `listAuditEvents`
- [x] `server/test/station-batches.api.spec.ts` - its Swagger check now covers only the "Station: batches" routes; a new check forbids any recipe-writing route across the whole station API (C-01)

**Evidence and docs**

- [x] `evidence/STEP-21-22-session-api.txt` - live run: operators, start, resume, live evaluation at seven Blue RSPL weights, scale offline, station status under faults, refusals
- [x] `evidence/STEP-17-dummy-data.json` - refreshed (operators added to the scenario)
- [x] `README.md` - the weighing module, the operators in the seed, `db:reset` for a clean demo
- [x] `memory-bank/standards/api-conventions.md` - the ADR-001 exception; `data-stack.md` - the ADR-002 and ADR-003 rules, readable ids for seeded reference data

### Key Decisions

- Design decisions 1-7 and ADR-001 to ADR-003 applied as approved.
- **Scale ids** `scale-3kg` / `scale-32kg` are station constants; the label ("3 kg precision"), display unit and capacity are derived from the gateway's scale list (class and capacity).

### Deviations from Plan

1. **New block reason `CONTAINER_MISSING`.** Unit 003's story 003 says a line with no container has "confirm blocked by 004". The evaluation reports `canConfirm: false, blockedBy: CONTAINER_MISSING` for such a line. No selectable seeded batch has a missing container.
2. **The scale list is kept after the first success** (`ScaleCatalog`). It is device configuration, so each 10 Hz live poll makes one scale call (the reading), not two. A failed lookup is not kept and is retried.
3. **Audit events are written by `SessionRepository`**, in the same statement or transaction as the session change. The model's separate `AuditEventRepository` was folded in, because every event belongs to a session write. It stays insert-only: nothing updates or deletes an event.
4. **The live view's `scale.label`, `uom` and `capacityMg` are null** when the scale list itself cannot be read. The scale is then shown offline.
5. **No API test for a negative reading.** The dummy's `set-weight` control refuses negative values, so this rule (U-09) is proven in the domain tests only.

### Finding for Review

**Story 003 AC1 says "93.4 g → under"; D-05 makes it NEAR.**

- 93.4 g is below the band and at least 90% of 94.0 g, so under the D-05 zone rule its zone is NEAR.
- Both sources agree it **cannot be confirmed**: `canConfirm: false`, `blockedBy: UNDER_TOLERANCE`.
- The code follows D-05 and the tests assert NEAR. The story's "under" reads as "under tolerance" (Workbook Step 22: "Below tolerance 93.4 g → cannot confirm").

### Dependencies Added

- None.

### Developer Notes

- Results: `npm run check` passes (format, lint, typecheck; 508 server tests in 35 suites, 2 client tests). The weighing domain is at 100% statements, branches, functions and lines; overall 99.77% lines.
- **Dev server restart:** the Nest watcher kept the old Prisma client types after the migration and had to be restarted once.
- **Dev database:** the evidence run left one ACTIVE session for B-24187 (the batch itself was reset to RELEASED). Under design decision 4, selecting B-24187 resumes that session; `npm run db:reset` clears it.
