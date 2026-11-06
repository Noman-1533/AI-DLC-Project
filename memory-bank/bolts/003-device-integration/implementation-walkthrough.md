---
stage: implement
bolt: 003-device-integration
created: 2026-11-06T06:25:00Z
---

## Implementation Walkthrough: device-integration (bolt 003)

### Summary

The training build now has two dummy scales: `scale-3kg` (precision, 100 mg steps) and `scale-32kg` (floor, 1 g steps). WeighingMS reads their net weight and stability, and tares them, only through `SCALE_GATEWAY` over HTTP. Trainers can make a scale dispense, overshoot, show an exact weight or have material removed, and the training reset returns every scale to 0 g with no tare. Everything new under `/api/_sim` is training-only.

### Structure Overview

- **Dummy devices** (`modules/dummy-devices`) is a new module. In this bolt it holds the scales; bolts 004 and 005 add the scanner and printer. Each scale is a small weight model that is computed from the time of each read: there is no background timer, so a fake clock makes the behaviour exact in tests. One controller serves the scale API and a second serves the training simulation controls. The module joins the training reset.
- **Scale gateway** (`modules/scale-gateway`) is new. It mirrors the OrgaTEX gateway: a port, a token, and a Dummy adapter that calls the scale API over HTTP. A 404 becomes `SCALE_NOT_FOUND`; any outage or unexpected answer becomes `SCALE_UNAVAILABLE` (503).
- **Shared** gains an injectable clock and the training scenario reader. The reader moved out of the Dummy OrgaTEX so both dummies read the single scenario file without importing each other.

### Completed Work

**Scenario and shared**
- [x] `server/prisma/seed/training-scenario.json` - adds the two scales with class, capacity and resolution
- [x] `server/src/shared/training-scenario/training-scenario.ts` - new home of the scenario types, file path, reader and validation; validation now also checks the scales
- [x] `server/src/modules/dummy-orgatex/infrastructure/scenario-loader.ts` - keeps only the database loader
- [x] `server/src/modules/dummy-orgatex/application/dummy-orgatex.service.ts`, `infrastructure/orgatex.repository.ts`, `server/prisma/seed.ts` - read the scenario from its new location
- [x] `server/src/shared/clock/clock.ts`, `clock.module.ts` - the clock interface, its token and the system clock, available everywhere
- [x] `server/src/shared/errors/domain-error.ts` - adds `SCALE_NOT_FOUND` (404) and `SCALE_UNAVAILABLE` (503)
- [x] `server/src/shared/config/app-config.ts`, `.env.example` - `SCALE_BASE_URL` and `SCALE_TIMEOUT_MS` with defaults

**Dummy Scale**
- [x] `server/src/modules/dummy-devices/scales/simulated-scale.ts` - the weight model: 34 ms steps easing towards the target, snap and stability, resolution rounding, tare, capacity limit
- [x] `server/src/modules/dummy-devices/scales/dummy-scale.service.ts` - builds the scales from the scenario; list, status, read, tare, the four simulation actions, reset
- [x] `server/src/modules/dummy-devices/scales/dummy-scale.controller.ts` - `GET /api/scales`, status, weight, `POST` tare
- [x] `server/src/modules/dummy-devices/scales/dummy-scale-sim.controller.ts` - dispense, overshoot, set-weight and remove, tagged training-only in Swagger
- [x] `server/src/modules/dummy-devices/scales/dto/scale.dto.ts`, `scale-sim.dto.ts` - response shapes and integer-mg request rules
- [x] `server/src/modules/dummy-devices/dummy-devices.module.ts` - the module; joins the training reset

**Gateway and wiring**
- [x] `server/src/modules/scale-gateway/scale.gateway.ts` - port, types and `SCALE_GATEWAY`
- [x] `server/src/modules/scale-gateway/dummy-scale.adapter.ts` - HTTP adapter with timeout and error mapping
- [x] `server/src/modules/scale-gateway/scale-gateway.module.ts` - binds the token to the adapter from config
- [x] `server/src/app.module.ts` - imports the clock, dummy devices and scale gateway modules

**Tests**
- [x] `server/src/modules/dummy-devices/scales/simulated-scale.spec.ts` - new: 20 model tests with a fake clock
- [x] `server/src/modules/scale-gateway/dummy-scale.adapter.spec.ts` - new: adapter calls and every error mapping
- [x] `server/test/dummy-scale.api.spec.ts` - new: every scale and simulation endpoint, 404s, validation, reset, Swagger tags, p95 of 100 reads
- [x] `server/test/scale-gateway.api.spec.ts` - new: the gateway over real HTTP on a random port, and an unreachable scale service
- [x] `server/test/test-app.ts` - a fake clock that can replace `CLOCK`
- [x] `server/test/architecture.spec.ts` - extended: the `_sim` rule allows every dummy module; only `app.module.ts` imports `dummy-devices`; the scale gateway does not use the database
- [x] `server/test/seed-scenario.spec.ts` - extended: the two scales and three scale validation errors
- [x] `server/test/dummy-orgatex-sim.api.spec.ts` - the reset now also names `scales`
- [x] `server/test/test-db.ts`, `dummy-orgatex.api.spec.ts`, `dummy-orgatex-write.api.spec.ts` - scenario import path

**Evidence and docs**
- [x] `evidence/STEP-16-scale-api.txt` - Swagger list and a live run of every scale endpoint and simulation action against the dev server
- [x] `evidence/STEP-17-dummy-data.json` - refreshed copy of the scenario file
- [x] `README.md` - the scale training controls and the two new modules

### Key Decisions

- **Plan decisions 1-6 applied as approved:** scales in the single scenario file; resolutions 100 mg and 1 000 mg; simulation values are net; the 0.4% step is of the target net weight; `SCALE_BASE_URL` / `SCALE_TIMEOUT_MS`; tare allowed while moving.
- **Weight computed on read:** each read replays the 34 ms steps since the previous one. Live, a 94.2 g dispense settles in about 2 s; in tests, a fake clock gives the same values every run.
- **Overshoot:** lands at target + 4.8 × tolerance, so Yellow RGB settles at 96.4 g.
- **Status is always online:** the offline switch and 2 s stale detection belong to bolt 004.

### Deviations from Plan

1. **Extra architecture rule:** the scale gateway must not use the database, like the existing OrgaTEX gateway rule. The planned "scale gateway doesn't import the dummy" rule is covered by the rule that only `app.module.ts` imports `dummy-devices`.

Everything else matches the plan.

### Dependencies Added

- None.

### Developer Notes

- Results: `npm run check` passes (format, lint, typecheck; 202 server and 2 client tests). New code has 100% line coverage; overall 99.65% lines, 83.9% branches.
- Scale state is in memory: restarting the server returns both scales to 0 g.
- `SCALE_BASE_URL` defaults to this server's own `/api`, because the dummy runs in the same process.
