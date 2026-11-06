---
stage: implement
bolt: 004-device-integration
created: 2026-11-06T12:10:00Z
---

## Implementation Walkthrough: device-integration (bolt 004)

### Summary

Trainers can now take either scale offline or make its readings stale, and WeighingMS notices through `SCALE_GATEWAY`: an offline scale fails at once with `SCALE_UNAVAILABLE`, and a reading more than 2 s old is treated as offline. Clearing a fault brings the scale back with its simulated weight intact. The Dummy Scanner reports its status through the new `SCANNER_GATEWAY`; a training scan is recorded and returned as keyboard-wedge keystrokes (code + Enter), and a scanner fault refuses scans with `SCANNER_UNAVAILABLE`. Everything new under `/api/_sim` is training-only.

### Structure Overview

- **Dummy devices** (`modules/dummy-devices`): each scale gets a small fault object that sits in front of its weight model. Offline hides the model behind a 503; stale serves the reading frozen at the moment the switch was turned on. The model itself keeps running, so the simulation controls work during a fault and recovery shows the current weight. The scanner is a new part of the same module: a status, a fault flag and a scan log, all in memory.
- **Scale gateway** (`modules/scale-gateway`): the adapter now receives the injected clock and judges freshness from each reading's own timestamp. Its status call reads the weight as well when the dummy says the scale is online, so a stale scale is reported offline. It keeps no state between calls.
- **Scanner gateway** (`modules/scanner-gateway`): new, built like the scale gateway. It only reads status; scanned codes reach the browser as keystrokes, never through the server.

### Completed Work

**Shared**
- [x] `server/src/shared/errors/domain-error.ts` - adds `SCANNER_UNAVAILABLE` (503)
- [x] `server/src/shared/config/app-config.ts`, `.env.example` - `SCANNER_BASE_URL` and `SCANNER_TIMEOUT_MS` with defaults
- [x] `memory-bank/standards/api-conventions.md` - `SCANNER_UNAVAILABLE` added to the 503 row

**Scale faults**
- [x] `server/src/modules/dummy-devices/scales/scale-fault.ts` - new: the offline and stale switches of one scale and the frozen reading
- [x] `server/src/modules/dummy-devices/scales/dummy-scale.service.ts` - status, weight and tare honour the faults; fault read and set; reset clears faults
- [x] `server/src/modules/dummy-devices/scales/dummy-scale-sim.controller.ts` - `GET`/`POST /api/_sim/scales/:scaleId/fault`, training-only
- [x] `server/src/modules/dummy-devices/scales/dummy-scale.controller.ts` - documents the 503 on weight and tare
- [x] `server/src/modules/dummy-devices/scales/dto/scale-sim.dto.ts`, `dto/scale.dto.ts` - fault request and state; status description

**Scanner**
- [x] `server/src/modules/dummy-devices/scanner/dummy-scanner.service.ts` - status, scan (recorded, returned as keystrokes), scan log, fault, reset
- [x] `server/src/modules/dummy-devices/scanner/dummy-scanner.controller.ts` - `GET /api/scanner/status`
- [x] `server/src/modules/dummy-devices/scanner/dummy-scanner-sim.controller.ts` - scan, scans, fault; training-only
- [x] `server/src/modules/dummy-devices/scanner/dto/scanner.dto.ts` - status, scan request and result, fault; the code rule
- [x] `server/src/modules/dummy-devices/dummy-devices.module.ts` - registers the scanner; it joins the training reset as `scanner`

**Gateways and wiring**
- [x] `server/src/modules/scale-gateway/dummy-scale.adapter.ts` - clock injected; readings older than 2 000 ms → `SCALE_UNAVAILABLE`; an invalid timestamp is a malformed reply; status checks freshness
- [x] `server/src/modules/scanner-gateway/scanner.gateway.ts`, `dummy-scanner.adapter.ts`, `scanner-gateway.module.ts` - new port, HTTP adapter and binding
- [x] `server/src/app.module.ts` - imports the scanner gateway module

**Tests**
- [x] `server/test/dummy-scale-fault.api.spec.ts` - new: offline, stale, recovery, flapping, read-back, reset, validation, Swagger
- [x] `server/test/dummy-scanner.api.spec.ts` - new: status, scan and keystrokes, scan log, invalid codes, fault, reset, Swagger
- [x] `server/test/scale-gateway.api.spec.ts` - extended: offline, stale at 2 000 / 2 001 ms, recovery and flapping through the real gateway with a shared fake clock
- [x] `server/test/scanner-gateway.api.spec.ts` - new: the scanner gateway over real HTTP
- [x] `server/src/modules/scale-gateway/dummy-scale.adapter.spec.ts` - extended: freshness boundary, stale tare, status freshness rules, invalid timestamp
- [x] `server/src/modules/scanner-gateway/dummy-scanner.adapter.spec.ts` - new: URL and every error mapping
- [x] `server/test/architecture.spec.ts` - the scanner gateway never uses the database
- [x] `server/test/dummy-orgatex-sim.api.spec.ts` - reset now names `scanner` too

**Evidence and docs**
- [x] `evidence/STEP-16-device-faults.txt` - live run of the scale faults and every scanner endpoint against the dev server
- [x] `README.md` - fault and scanner controls, the new module

### Key Decisions

- **Plan decisions 1-6 applied as approved:** `offline` and `stale` switches; offline status is 200 `online: false` with weight and tare 503; scan codes are 1-64 characters without spaces or control characters; story 004 AC2 is delivered server-side here; `SCANNER_UNAVAILABLE` added; `SCANNER_BASE_URL` / `SCANNER_TIMEOUT_MS`.
- **A fault is a view, not a state change:** a dispense started during an offline fault keeps running and is visible, settled, once the fault is cleared (live evidence: 96.4 g).
- **Tare during a fault:** refused with 503 while offline and changes nothing; while stale it reaches the live model, and the frozen reading stays until the switch is cleared.
- **Stale twice keeps the first freeze,** so a repeated switch can't make a stopped scale look fresh again.

### Deviations from Plan

1. **Architecture rule as one parameterised test:** the "gateway never uses the database" rule now runs for both `scale-gateway` and `scanner-gateway`.

Everything else matches the plan.

### Dependencies Added

- None.

### Developer Notes

- Results: `npm run check` passes (format, lint, typecheck; 270 server and 2 client tests). New code has 100% line coverage; overall 99.71% lines, 84.78% branches.
- Each stale poll logs one error line in the adapter, as every other `SCALE_UNAVAILABLE` does. At 10 Hz this is noisy while a scale is stale; the station UI bolt can decide whether to slow polling.
- Fault and scan state is in memory: a server restart clears it, like the training reset.
