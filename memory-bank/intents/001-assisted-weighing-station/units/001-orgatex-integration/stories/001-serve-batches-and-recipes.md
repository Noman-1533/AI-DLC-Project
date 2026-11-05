---
id: 001-serve-batches-and-recipes
unit: 001-orgatex-integration
intent: 001-assisted-weighing-station
status: complete
priority: must
created: '2026-11-04T12:21:39Z'
assigned_bolt: 001-orgatex-integration
implemented: true
---

# Story: 001-serve-batches-and-recipes

## User Story

**As a** WeighingMS station (system user)
**I want** the Dummy OrgaTEX API to serve the station's batch queue, batch headers and recipes from a seeded training scenario
**So that** the station can be built and demonstrated against realistic OrgaTEX data without the real MES

## Requirements

DB-1 (read part), DB-2 · source data for FR-1, FR-2, FR-3, FR-5 · IR-07, NFR-14 · A-01

## Acceptance Criteria

- [ ] **Given** the seed is loaded, **When** `GET /api/batches` is called, **Then** it returns `{ items: [...] }` with B-24187, B-24188 (RELEASED) and B-24190, B-24191 (QUEUED), carrying the prototype's order, machine, fabric, shade and component count
- [ ] **Given** B-24187 exists, **When** `GET /api/batches/B-24187` is called, **Then** the header is returned (SO-9931, JET-04, 100% CTN knit · 480 kg, Teal 4C, RELEASED, releasedAt)
- [ ] **Given** B-24187 exists, **When** `GET /api/batches/B-24187/recipe` is called, **Then** the 5 scenario components are returned in sequence 1–5 with code, name, colour, `targetMg`, `toleranceMg`, `uom` and lot (e.g. seq 3: DYE-4471 · 94000 · 500 · g · 2026-0387)
- [ ] **Given** an unknown id, **When** either batch endpoint is called, **Then** `404 BATCH_NOT_FOUND`
- [ ] **Given** a batch is removed from the seed JSON, **When** the seed is reloaded, **Then** it no longer appears anywhere (proves there is no hard-coding)
- [ ] **Given** WeighingMS needs OrgaTEX data, **When** it reads, **Then** it uses `OrgatexGateway` → `DummyOrgatexAdapter` over HTTP (SC-1), never the `orgatex` schema

## UI/UX Impact

None directly. This is the source of every value in the queue (V1) and in the weigh header and rail (V2).

## API Dependencies

Provides `GET /api/batches`, `GET /api/batches/:batchId`, `GET /api/batches/:batchId/recipe` (WB-16 training contract).

## Test Expectations

- Supertest against `weighingms_test`: status codes and payloads match the seed file.
- Adapter unit test: an HTTP or network error maps to `ORGATEX_UNAVAILABLE`.
- WB-16/17 evidence: `curl` outputs.

## Technical Notes

- Prisma `orgatex` schema, written only by this module.
- A single JSON seed file also feeds the WeighingMS masters (003) and the scales (002).
- Integer mg throughout.

## Dependencies

### Requires
- Platform foundation (NestJS, Prisma, Docker Postgres)

### Enables
- 003/001, 003/002, 003/003

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Batch with zero components | Recipe returns `{ items: [] }` |
| Id in different case (`b-24187`) | 404 (ids are exact) |

## Out of Scope

- Selectability rules (003)
- Status writes and consumption (story 002)
