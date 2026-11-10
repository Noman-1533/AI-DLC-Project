---
standard: api-conventions
status: approved
approved_by: human (requested lightweight version)
approved_at: 2026-10-26T14:25:00Z
depends_on: [tech-stack, coding-standards]
---

# API Conventions

## Overview

Lightweight REST/JSON conventions for every WeighingMS HTTP API — both the training-time Dummy APIs (OrgaTEX, Scale, Scanner, Printer) and WeighingMS's own endpoints. These are **training contracts**, not claims about the real OrgaTEX or device interfaces (BRD A-01, A-05 remain unresolved).

## API Style

- REST over HTTP, JSON request/response bodies.
- Served by NestJS under the global prefix **`/api`**.
- Resources are plural nouns in kebab-case: `/api/batches`, `/api/scales`, `/api/tickets`.
- Path parameters in camelCase: `/api/batches/:batchId/recipe`.
- Actions that are not plain CRUD are sub-resources: `POST /api/scales/:scaleId/tare`, `POST /api/batches/:batchId/consumption`.
- **WeighingMS's own station API** lives under **`/api/station/...`** (e.g. `GET /api/station/batches`, `POST /api/station/batches/:batchId/select`). The UI calls only these; `/api/batches…` is the Dummy OrgaTEX training contract, which WeighingMS reaches only through `ORGATEX_GATEWAY` (bolt 006, plan decision 1).

## Versioning

- **No version segment** (`/api/batches`, not `/api/v1/batches`) — matches the Workbook's training contract.
- The BRD's `/api/v1/...` shape (§10.1) describes the *assumed real* OrgaTEX interface; the `OrgatexGateway` adapter absorbs any difference.

## Request / Response Format

- Field names: **camelCase**.
- **Quantities are integer milligrams** with an `Mg` suffix (`targetMg: 94000`, `toleranceMg: 500`). A separate `uom` field (`"g"` | `"kg"`) states the display unit; conversion happens only in the client.
- Timestamps: ISO 8601 UTC strings (`"2026-10-26T14:55:00Z"`).
- Single resource → the object itself.
- Collection → `{ "items": [ ... ] }` (leaves room for metadata later).
- Request bodies validated by DTOs (`class-validator`); unknown properties rejected (`whitelist` + `forbidNonWhitelisted`).

## Status Codes

| Code | Use |
|------|-----|
| 200 | Successful GET; successful action POST (e.g. `POST /consumption`, `POST /tare`) |
| 201 | POST that creates a new resource (e.g. `POST /api/tickets`) |
| 400 | `VALIDATION_FAILED` — malformed request |
| 404 | `*_NOT_FOUND` — unknown batch, scale, etc. |
| 409 | State conflict — `BATCH_NOT_RELEASED`, `BATCH_INCOMPLETE`, already completed |
| 422 | Domain rule violation — `OUT_OF_TOLERANCE` |
| 503 | Device / integration unavailable — `SCALE_UNAVAILABLE`, `SCANNER_UNAVAILABLE`, `ORGATEX_UNAVAILABLE`, `PRINTER_UNAVAILABLE` |

**Exception (ADR-001):** a *polled read model* that carries a device state reports device availability in the body with `200` instead of `503` - today only `GET /api/station/sessions/{sessionId}/live` (`scale.online: false`, `canConfirm: false`, `blockedBy: SCALE_OFFLINE`). Actions (start, tare, confirm) keep `503`.
| 500 | Unexpected error only |

## Error Response Format

As defined in coding-standards:

```json
{ "error": { "code": "OUT_OF_TOLERANCE", "message": "Human-readable message", "details": {} } }
```

`code` values are stable, UPPER_SNAKE, and are what the client and tests assert on.

## Idempotency

- `POST /api/batches/:batchId/consumption` requires an **`Idempotency-Key`** header (BRD IR-08).
- Repeating a request with the same key returns the original result and never double-posts.

## Pagination

- None. Batch queues and recipes are small; revisit only if a requirement demands it.

## Training-only Simulation Endpoints

- Controls that exist only to drive the dummies (e.g. setting a simulated scale weight, forcing a device/OrgaTEX fault for failure tests) live under a separate prefix: **`/api/_sim/...`**.
- They are clearly training-only, never called by production-path WeighingMS logic, and are documented as such. Exact endpoints are defined during Construction.

## Documentation

- OpenAPI generated via `@nestjs/swagger`, served at `/api/docs` — doubles as evidence of the agreed API contract.
