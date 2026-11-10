---
stage: implement
bolt: 005-ticket-printing
created: 2026-11-10T10:47:00Z
---

## Implementation Walkthrough: ticket-printing (bolt 005)

### Summary

The Dummy Integration Layer is complete. The Dummy Printer accepts a print-ready ticket on `POST /api/tickets`, stores it as a print job and answers `201` with a ticket id and a plain-text preview. Its status feeds the strip, and a training-only fault makes printing answer `503 PRINTER_UNAVAILABLE` until it is cleared, after which a retry prints. WeighingMS reaches the printer only through the new `PRINTER_GATEWAY`. Composing the ticket from the weighing records and the WeighingMS print action follow in bolt 015.

### Structure Overview

- **Dummy printer** (`modules/dummy-printer`): a service with an online flag, an in-memory job list and a ticket sequence; a renderer that lays the ticket out as text; the printer controller (`/api/tickets`, `/api/printer/status`) and a separate training-only controller (`/api/_sim/printer/…`). It joins the training reset as `printer`.
- **Printer gateway** (`modules/printer-gateway`): built like the scale and scanner gateways. The adapter keeps no state and never retries on its own; it tells a rejected ticket (`VALIDATION_FAILED`) apart from an outage (`PRINTER_UNAVAILABLE`).

### Completed Work

**Shared**
- [x] `server/src/shared/errors/domain-error.ts` - adds `PRINTER_UNAVAILABLE` (503)
- [x] `server/src/shared/config/app-config.ts`, `.env.example` - `PRINTER_BASE_URL` and `PRINTER_TIMEOUT_MS` (default 2 000 ms)

**Dummy printer** (new)
- [x] `server/src/modules/dummy-printer/dto/printer.dto.ts` - ticket, barcode, print result, job, status and fault; the training limits
- [x] `server/src/modules/dummy-printer/ticket-render.ts` - the plain-text preview
- [x] `server/src/modules/dummy-printer/dummy-printer.service.ts` - print (new job and ticket id each time), status, jobs, fault, reset
- [x] `server/src/modules/dummy-printer/dummy-printer.controller.ts` - `POST /api/tickets`, `GET /api/printer/status`
- [x] `server/src/modules/dummy-printer/dummy-printer-sim.controller.ts` - fault and jobs, training-only
- [x] `server/src/modules/dummy-printer/dummy-printer.module.ts` - registration and the training reset

**Gateway and wiring** (new)
- [x] `server/src/modules/printer-gateway/printer.gateway.ts` - port, ticket and receipt types, `PRINTER_GATEWAY`
- [x] `server/src/modules/printer-gateway/dummy-printer.adapter.ts` - HTTP adapter and error mapping
- [x] `server/src/modules/printer-gateway/printer-gateway.module.ts` - binding from config
- [x] `server/src/app.module.ts` - imports both modules

**Tests**
- [x] `server/test/dummy-printer.api.spec.ts` - new (34 tests): print and preview, job storage, two prints → two jobs, status, fault → 503 with nothing stored, retry, read-back, OrgaTEX untouched, 20 invalid tickets, the limits, reset, Swagger
- [x] `server/test/printer-gateway.api.spec.ts` - new (5 tests): binding, print, fault → `PRINTER_UNAVAILABLE` and offline, retry after restore, rejected ticket → `VALIDATION_FAILED`, unreachable printer
- [x] `server/src/modules/printer-gateway/dummy-printer.adapter.spec.ts` - new (20 tests): URL, method and body; 400 details; every outage case; malformed receipts and status
- [x] `server/src/modules/dummy-printer/ticket-render.spec.ts` - new: layout, blank lines, text kept as given
- [x] `server/test/architecture.spec.ts` - only `app.module.ts` imports the printer dummy; the printer gateway never uses the database
- [x] `server/test/dummy-orgatex-sim.api.spec.ts`, `dummy-scanner.api.spec.ts` - the reset now names `printer` too

**Evidence and docs**
- [x] `evidence/STEP-16-printer-api.txt` - live run of every printer endpoint against the dev server
- [x] `README.md` - the printer modules, controls and the ticket body

### Key Decisions

- **Plan decisions 1-6 applied as approved:** a print-ready ticket; plain-text preview with training limits; story 002 delivered at printer and gateway level (audit event and batch check carried by bolt 015); a rejected ticket is `VALIDATION_FAILED`; jobs in memory; `PRINTER_BASE_URL` / `PRINTER_TIMEOUT_MS`.
- **The stored job keeps a copy of the ticket,** so later changes to the caller's object can't alter the evidence.

### Deviations from Plan

None.

### Dependencies Added

- None.

### Developer Notes

- **Defect caught while writing the tests:** a ticket with no `barcode` passed validation (nested validation skips a missing object) and would have failed inside the renderer. `barcode` is now required to be an object; the missing, `null` and text cases are tested.
- Results: `npm run check` passes (format, lint, typecheck; 342 server and 2 client tests). New code has 100% line coverage; overall 99.75% lines, 85.13% branches. The branch gaps in the two printer controllers are decorator metadata, as in earlier bolts.
- The PostgreSQL container was down after the machine restarted; `npm run db:up` brought it back with its data.
