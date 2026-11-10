---
id: 002-print-ticket-via-printer
unit: 005-ticket-printing
intent: 001-assisted-weighing-station
status: complete
priority: must
created: '2026-11-04T12:21:39Z'
assigned_bolt: 005-ticket-printing
implemented: true
---

# Story: 002-print-ticket-via-printer

## User Story

**As an** operator
**I want** to print the ticket (F1) and, if the printer is down, retry later without affecting the completed batch
**So that** a printer problem never costs me a re-weigh

## Requirements

FR-18 AC1 · FR-20 AC3 · DB-5, DB-6 (printer) · D-13 · IR-16, IR-18 · A-04

## Acceptance Criteria

- [ ] **Given** a composed ticket, **When** printing, **Then** WeighingMS sends it through `PRINTER_GATEWAY` → `DummyPrinterAdapter` → `POST /api/tickets` → `201 Created` with ticketId and rendered content; a TICKET audit event is written
- [ ] **Given** `POST /api/_sim/printer/fault {"unavailable": true}`, **When** printing, **Then** `503 PRINTER_UNAVAILABLE`; the batch stays complete; consumption is unaffected
- [ ] **Given** the fault cleared, **When** Retry, **Then** `201`
- [ ] **Given** printer status, **When** requested through the gateway, **Then** online/offline for the strip

## UI/UX Impact

Print ticket (F1) on V3; "Printer unavailable" + Retry; PRINTER strip dot.

## API Dependencies

Provides `POST /api/tickets` (dummy), printer status, `/api/_sim/printer/fault`; a WeighingMS print action.

## Test Expectations

- Supertest: 201 with preview; 503 under the fault; retry; the dummy stores the job.

## Technical Notes

- The dummy stores print jobs for evidence (WB-27).

## Dependencies

### Requires
- Platform foundation. The Dummy Printer, gateway, status and fault accept any ticket payload, so they are built with the dummy layer (WB-16).
- Printing a *composed* ticket from a completed batch also needs 005/001. That action is wired in the same bolt as 005/001.

### Enables
- 004/013 (printer status), 005/001 (print action), 006/006, 006/008

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Print pressed twice quickly | Two jobs; the second is a print, not a reprint, unless 005/003 is delivered |

## Out of Scope

- Reprint marking (005/003)
