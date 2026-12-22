---
standard: data-stack
status: approved
approved_by: human
approved_at: 2026-10-26T14:20:00Z
depends_on: [tech-stack]
---

# Data Stack

## Overview

WeighingMS persists data in **PostgreSQL 16** running locally in **Docker**, accessed through **Prisma**. The training-time Dummy OrgaTEX and WeighingMS's own data live in separate PostgreSQL schemas so the dummy external system stays isolated behind its API, exactly as a real OrgaTEX would.

## Database

**PostgreSQL 16 (Docker Compose, local).**

- Provisioned via `docker-compose.yml` at the repository root (`docker compose up -d`).
- Chosen by the team over SQLite: closer to a production setup, real transactional durability (BRD NFR-05 — a confirmed weighing survives immediate power loss), and native schema separation.
- Self-hosted locally; no managed/cloud database in scope.
- Prerequisite: Docker must be running before the application or tests start (documented in README and npm scripts).

### Databases

| Database | Purpose |
|---|---|
| `weighingms` | Development / demo |
| `weighingms_test` | Automated tests (Jest, Playwright); reset and re-seeded before each run |

### Schemas (ownership boundary)

| Schema | Owner | Contents |
|---|---|---|
| `orgatex` | Dummy OrgaTEX adapter module **only** | Batch queue, batch header, recipe, recipe components, tolerances, dyestuffs, dyestuff lots, received consumption postings |
| `weighingms` | WeighingMS modules | Weighing sessions, weighing records, overrides, compensations (if adopted), tickets, audit events, scale configuration, container master, operators |

**Rule:** WeighingMS modules MUST NOT query the `orgatex` schema directly. All OrgaTEX data is obtained through the `/api/batches…` endpoints / `OrgatexGateway` adapter. This mirrors BRD C-01/C-02 and IR-07 and keeps the dummy honest — replacing it with real OrgaTEX must not affect WeighingMS data.

### Configuration

- Connection via `DATABASE_URL` in `.env`; `.env.example` committed with local training-only credentials.
- No real credentials are ever committed.

## ORM / Database Client

**Prisma** (with multi-schema support for `orgatex` + `weighingms`).

- Schema-first, type-safe client; integrates cleanly with NestJS via an injectable `PrismaService`.
- Prisma Migrate manages schema changes; migrations are committed.
- A single seed script loads the training scenario (batch B-24187 / SO-9931 / JET-04 / Teal 4C, its five components, the 3 kg precision and 32 kg floor scales, and the other queued batches) from one JSON source file, which also serves as workbook evidence `STEP-17-dummy-data.json`.

## Data Rules

1. **Quantities are integers in milligrams** (`Int` columns, `number` in TypeScript domain code).
   - e.g. 94.0 g → `94000`; ±0.5 g → `500`; 32 kg → `32000000`.
   - Satisfies BRD NFR-16 (no floating point for quantities); tolerance comparisons are exact integer comparisons.
   - Conversion to display units (g / kg) happens only at the presentation boundary.
   - `NUMERIC`/Prisma `Decimal` deliberately not used to avoid Decimal-object arithmetic throughout the domain.
2. **Confirmed records are immutable** (BRD DR-02). Weighing records, overrides and audit events are insert-only; corrections are new records referencing the original. Every insert-only table carries the `refuse_change` trigger, which refuses UPDATE and DELETE in the database, and test clean-up uses `TRUNCATE` (ADR-004).
3. **Snapshot on record.** Target and tolerance min/max are copied onto each weighing record at confirmation time (BRD §9.2 note, BR-14). The session itself copies its recipe lines (target, tolerance, lot, container, tare, selected scale) when it starts, and works only from that copy (ADR-003).
4. **Timestamps** stored as `timestamptz`, UTC.
5. **Identifiers:** OrgaTEX-sourced entities keep their business IDs (e.g. `B-24187`); WeighingMS-owned records use UUIDs. Seeded reference data keeps readable ids (containers `C-09`, operators `OP-01`).
6. **Constraints Prisma cannot express** (e.g. a partial unique index) are added as raw SQL in the migration, named in a comment on the Prisma model, and covered by a test that fails if they disappear (ADR-002: one ACTIVE session per batch).

## Decision Relationships

- PostgreSQL schemas ⇄ adapter pattern (tech-stack): the schema split is the data-level counterpart of the `OrgatexGateway` interface.
- Prisma ⇄ NestJS: injected `PrismaService` per module; repositories wrap Prisma so domain logic stays persistence-agnostic.
- Integer milligrams ⇄ tolerance tests: exact boundary behaviour at 93.5 g / 94.5 g is guaranteed by integer arithmetic.
- Docker ⇄ testing: `weighingms_test` gives Jest and Playwright a reproducible, isolated dataset.
