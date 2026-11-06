---
unit: 001-orgatex-integration
intent: 001-assisted-weighing-station
phase: inception
status: complete
unit_type: backend
default_bolt_type: simple-construction-bolt
created: '2026-11-04T12:04:35Z'
updated: '2026-11-04T12:19:48Z'
---

# Unit Brief: OrgaTEX Integration

## Purpose

Provide the **training substitute for the OrgaTEX MES** (the Dummy OrgaTEX API), together with the single gateway (`ORGATEX_GATEWAY`) through which WeighingMS reaches OrgaTEX. Replacing the dummy with the real OrgaTEX must change only this unit's adapter and binding (IR-07, NFR-14).

## Scope

### In Scope
- Dummy OrgaTEX HTTP contract (WB-16, DB-1):
  - `GET /api/batches`
  - `GET /api/batches/:batchId`
  - `GET /api/batches/:batchId/recipe`
  - `POST /api/batches/:batchId/consumption`
- `orgatex` Prisma schema (batches, recipe components, dyestuffs, lots, received consumption), written **only** by this module.
- Seed loader from the single scenario JSON file (DB-2: B-24187/B-24188 RELEASED, B-24190/B-24191 QUEUED, and recipes).
- Idempotent consumption store: same `Idempotency-Key` → same response, no duplicate lines (NFR-5).
- Batch status transitions in the dummy: → WEIGHING (mechanism per U-06) and → WEIGHED on consumption.
- Training fault switch `/api/_sim/orgatex/...` (unavailable/restore) and the training reset (DB-6).
- `OrgatexGateway` interface, `ORGATEX_GATEWAY` token and `DummyOrgatexAdapter`, which calls the HTTP contract over a configurable base URL (SC-1). Adapter errors are mapped to `ORGATEX_UNAVAILABLE`.

### Out of Scope
- Deciding which batches the station may weigh (003).
- When to post consumption, and PENDING/Retry (004).
- Any real OrgaTEX protocol (A-01, A-02 unresolved).

---

## Assigned Requirements

| FR | Requirement | Priority |
|----|-------------|----------|
| FR-17 | OrgaTEX write-back: consumption contract, idempotency, storage, batch → WEIGHED | Must |

Also delivers **DB-1**, **DB-2** (OrgaTEX part + seed loader) and **DB-6** (OrgaTEX fault). It is the read source for FR-1, FR-2, FR-3 and FR-5, which are owned by 003.

---

## Domain Concepts

### Key Entities
| Entity | Description | Attributes |
|--------|-------------|------------|
| OrgatexBatch | Batch as OrgaTEX holds it | batchId, orderNo, machine, fabric, fabricWeight, shade, status (QUEUED/RELEASED/WEIGHING/WEIGHED/CANCELLED), releasedAt, stationId |
| OrgatexRecipeComponent | One recipe line | batchId, seq, dyestuffCode, name, colour, targetMg, toleranceMg, uom, lotNo |
| Dyestuff / Lot | Master and lot data | code, name, colour; lotNo |
| ConsumptionPosting | Received write-back | batchId, idempotencyKey, sessionId, operator, completedAt, lines[], receivedAt |

### Key Operations
| Operation | Description | Inputs | Outputs |
|-----------|-------------|--------|---------|
| listBatches | Station queue | stationId | `{ items: Batch[] }` |
| getBatch / getRecipe | Header / components | batchId | Batch / `{ items: Component[] }`; 404 |
| setStatus | → WEIGHING (training mechanism) | batchId, status | Batch |
| postConsumption | Store write-back idempotently; → WEIGHED | batchId, key, lines | 200 + posting receipt (same result on replay) |
| setFault / reset | Training-only | — | — |

---

## Story Summary

| Metric | Count |
|--------|-------|
| Total Stories | 3 |
| Must Have | 3 |
| Should Have | 0 |
| Could Have | 0 |

### Stories

| Story ID | Goal | Priority | Status |
|----------|------|----------|--------|
| 001-serve-batches-and-recipes | the Dummy OrgaTEX API to serve the station's batch queue, batch headers and recipes from a seeded training scenario | Must | Planned |
| 002-accept-consumption-write-back | the Dummy OrgaTEX to accept the batch status change to WEIGHING, and an idempotent consumption posting that marks the batch WEIGHED | Must | Planned |
| 003-simulate-orgatex-outage-and-reset | to make the Dummy OrgaTEX unavailable, restore it, and reset the training scenario | Must | Planned |

---

## Dependencies

### Depends On
| Unit | Reason |
|------|--------|
| — | Platform foundation only |

### Depended By
| Unit | Reason |
|------|--------|
| 003-batch-recipe-management | Reads batches, recipes and lots; sets WEIGHING |
| 004-weighing-session | Posts consumption |
| 006-weighing-station-ui | Simulation panel uses the OrgaTEX fault switch / reset |

### External Dependencies
| System | Purpose | Risk |
|--------|---------|------|
| OrgaTEX MES (real, not connected) | Future adapter target | **High**: interface unknown (A-01, A-02) |

---

## Technical Context

### Suggested Technology
NestJS module `dummy-orgatex` (controller + service + Prisma repository); a separate `orgatex-gateway` provider in WeighingMS; `class-validator` DTOs; `@nestjs/swagger`.

### Integration Points
| Integration | Type | Protocol |
|-------------|------|----------|
| WeighingMS → Dummy OrgaTEX | API | REST/JSON over loopback HTTP (SC-1) |

### Data Storage
| Data | Type | Volume | Retention |
|------|------|--------|-----------|
| Batches, recipes, lots, consumption | PostgreSQL, schema `orgatex` | Tens of rows | Until training reset |

---

## Constraints

- Training contract only. It makes no claim about the real OrgaTEX interface.
- WeighingMS code never imports this module's repository or reads the `orgatex` schema. It uses only `ORGATEX_GATEWAY`.
- Quantities are integer mg; no version segment in paths.

---

## Success Criteria

### Functional
- [ ] `curl /api/batches`, `/api/batches/B-24187`, `/api/batches/B-24187/recipe` return the seeded scenario (WB-16/17 evidence).
- [ ] Posting consumption twice with the same key stores one posting and returns the same `200` body.
- [ ] After consumption, B-24187 is WEIGHED.
- [ ] With the fault switch on, the gateway raises `ORGATEX_UNAVAILABLE`.

### Non-Functional
- [ ] Swapping the adapter requires no change outside this unit (NFR-14).

### Quality
- [ ] Supertest coverage of every endpoint; server coverage ≥ 80%.

---

## Bolt Suggestions

| Bolt | Type | Stories | Objective |
|------|------|---------|-----------|
| bolt-orgatex-1 | Simple | read contract + seed | Dummy read endpoints, schema, seed, gateway |
| bolt-orgatex-2 | Simple | write-back + faults | Idempotent consumption, status transitions, fault/reset |

## Notes
U-06 (the WEIGHING status mechanism) is to be settled in this unit's first bolt.
