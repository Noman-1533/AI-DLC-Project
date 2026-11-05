---
id: 001-orgatex-integration
unit: 001-orgatex-integration
intent: 001-assisted-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 001-serve-batches-and-recipes
created: '2026-11-04T12:38:32Z'
started: '2026-11-05T06:39:49Z'
completed: '2026-11-05T12:32:37Z'
current_stage: null
stages_completed:
  - name: plan
    completed: '2026-11-05T10:52:39Z'
    artifact: implementation-plan.md
  - name: implement
    completed: '2026-11-05T12:29:07Z'
    artifact: implementation-walkthrough.md
  - name: test
    completed: '2026-11-05T12:32:26Z'
    artifact: test-walkthrough.md
requires_bolts: []
enables_bolts:
  - 002-orgatex-integration
  - 003-device-integration
  - 005-ticket-printing
requires_units: []
blocks: false
complexity:
  avg_complexity: 2
  avg_uncertainty: 1
  max_dependencies: 1
  testing_scope: 2
---

# Bolt: 001-orgatex-integration

## Overview

Platform foundation + Dummy OrgaTEX read contract + scenario seed

**Workbook steps served**: WB-14, WB-15, WB-16, WB-17, WB-18

## Objective

Stand up the runnable skeleton (npm workspaces, NestJS server with `/api` prefix, Vite React client served by NestJS, Docker Compose PostgreSQL 16 with `weighingms` + `weighingms_test`, Prisma multi-schema, `DomainError` + global exception filter, Logger, config, Swagger at `/api/docs`, ESLint/Prettier/Jest/Vitest/Playwright wiring, `npm run check`). Then deliver the Dummy OrgaTEX read endpoints, the `orgatex` schema, the single JSON scenario seed and the `ORGATEX_GATEWAY` with `DummyOrgatexAdapter` over HTTP (SC-1).

## Stories Included

- **001-serve-batches-and-recipes**: the Dummy OrgaTEX API to serve the station's batch queue, batch headers and recipes from a seeded training scenario (Must)

## Bolt Type

**Type**: Simple Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/simple-construction-bolt.md`

## Stages

- ✅ **1. Plan**: Complete (approved 2026-11-05T10:52:39Z, Checkpoint 5) → implementation-plan.md
- ✅ **2. Implement**: Complete (approved 2026-11-05T12:29:07Z) → source code + implementation-walkthrough.md
- ✅ **3. Test**: Complete (approved 2026-11-05T12:32:26Z) → test-walkthrough.md

Human validation checkpoint after the Plan stage and after Test (Workbook Checkpoint 5 pattern).

## Dependencies

### Requires
- None (first bolt)

### Enables
- 002-orgatex-integration
- 003-device-integration
- 005-ticket-printing

## Expected Outcome

- `docker compose up -d` + `npm run dev` start the app locally; `npm run check` passes on an empty-but-wired project
- `GET /api/batches`, `/api/batches/B-24187`, `/api/batches/B-24187/recipe` return the seeded scenario (WB-17/18 curl evidence)
- Seed file `STEP-17-dummy-data.json` is the single source for the scenario
- `OrgatexGateway` + `DummyOrgatexAdapter` bound via DI; Swagger shows the contract

## Test Expectations

- Supertest: each read endpoint 200/404 against `weighingms_test`; payload equals seed
- Adapter unit test: HTTP failure → `ORGATEX_UNAVAILABLE`
- Smoke: `npm run check` green (format, lint, typecheck, tests)

## Success Criteria

- [x] All included stories implemented and their acceptance criteria met
- [x] Tests passing; `npm run check` green
- [ ] Coverage targets respected (domain 100% branches, server ≥ 80%): server lines 98.83%, branches 77.22%; no domain layer yet (see test-walkthrough.md)
- [x] Human review complete
- [ ] Commits follow `feat(001-orgatex-integration): ...`
