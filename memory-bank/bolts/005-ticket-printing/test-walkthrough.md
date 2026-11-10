---
stage: test
bolt: 005-ticket-printing
created: 2026-11-10T10:49:51Z
---

## Test Report: ticket-printing (bolt 005)

### Summary

- **Tests**: 351/351 passed (server Jest 349 in 23 suites, client Vitest 2)
- **Coverage (server, Jest)**: 99.75% lines, 99.67% statements, 99.52% functions, 85.19% branches. New code: 100% lines; the printer service, renderer, DTOs and adapter also 100% branches.
- **Quality gate**: `npm run check` green (Prettier, ESLint type-aware, TypeScript, Jest, Vitest)
- **Defects found and fixed in this stage**: 1 (see Issues Found). The review added 7 tests.

### Test Files

New in this bolt:

- [x] `server/test/dummy-printer.api.spec.ts` - Supertest with a fake clock (36 tests):
  - **Printing:** 201 with ticket id, batch, time and the exact preview; the job stored with the ticket as received; printing twice → two jobs, `TKT-000001` and `TKT-000002`.
  - **Status and fault:** online; under the fault 503 `PRINTER_UNAVAILABLE`, nothing stored, status offline; restore → retry prints; read-back; three invalid fault bodies → 400.
  - **D-13:** a printer fault and a print leave B-24187 RELEASED with no OrgaTEX postings.
  - **Validation:** 20 invalid tickets → 400 and nothing stored (missing, empty or too long fields, line breaks and tabs, empty or 101-line list, missing, `null` or text barcode, wrong symbology, non-ASCII barcode, extra fields); the limits accepted (100 lines of 80 characters, blank lines, 64-character barcode); **new:** 80-character header and 64-character batch id accepted; **new:** five prints sent at once get five distinct ticket ids.
  - **Reset and Swagger:** online, no jobs, ids restart; the reset names all four dummies; printer API tagged as the dummy with 201/400/503 documented, controls training-only.
- [x] `server/test/printer-gateway.api.spec.ts` - `PRINTER_GATEWAY` over real HTTP (5 tests): binding from config; print → receipt; fault → `PRINTER_UNAVAILABLE` and offline, retry after restore → 201; rejected ticket → `VALIDATION_FAILED` naming the field; unreachable printer → `PRINTER_UNAVAILABLE` for print and status.
- [x] `server/src/modules/printer-gateway/dummy-printer.adapter.spec.ts` - stubbed fetch (23 tests): URL, method and JSON body; extra receipt fields dropped; 400 with and without usable details → `VALIDATION_FAILED`; 503, 500, 404, network error, timeout, non-Error rejection, invalid JSON and four malformed receipts → `PRINTER_UNAVAILABLE`; **new:** status under 503 and network error; **new:** a 400 on status is an outage, not a rejected ticket; malformed status.
- [x] `server/src/modules/dummy-printer/dummy-printer.service.spec.ts` - **new** (2 tests): the stored job is a copy the caller can't change afterwards; a print refused under the fault uses no ticket id.
- [x] `server/src/modules/dummy-printer/ticket-render.spec.ts` - 2 tests: layout order with the barcode last; blank lines and non-ASCII text kept.
- [x] `server/test/architecture.spec.ts` - only `app.module.ts` imports the printer dummy; the printer gateway never uses the database; `/api/_sim` rule unchanged.
- [x] `server/test/dummy-orgatex-sim.api.spec.ts`, `dummy-scanner.api.spec.ts` - the reset names `printer`.

The suites from bolts 001-004 pass unchanged.

### Acceptance Criteria Validation

**Story 002 - print ticket via printer**
- ✅ **Ticket sent through `PRINTER_GATEWAY` → `DummyPrinterAdapter` → `POST /api/tickets` → `201` with ticketId and rendered content**: API + gateway tests, live evidence (`TKT-000001`). *The TICKET audit event is written by the WeighingMS print action in bolt 015 (plan decision 3).*
- ✅ **Fault `{unavailable: true}` → `503 PRINTER_UNAVAILABLE`; consumption unaffected**: API + gateway tests, live; OrgaTEX batch status and postings unchanged. *"The batch stays complete" on a real weighing session is checked with the print action in bolt 015.*
- ✅ **Fault cleared → Retry → `201`**: API + gateway tests, live (`TKT-000002`)
- ✅ **Printer status through the gateway → online/offline**: gateway test, live
- ✅ **Edge case, print pressed twice → two jobs**: API test (sequential and simultaneous), live

### Issues Found

1. **A 400 on the status call was reported as a rejected ticket (fixed).** The adapter turned any 400 into `VALIDATION_FAILED` "The printer rejected the ticket", including on `GET /printer/status`, where no ticket is sent. Only the print call can now be rejected; a 400 anywhere else is `PRINTER_UNAVAILABLE` like other unexpected answers. The new test failed before the fix.

(A missing `barcode` passing validation was found and fixed during Implement; see the implementation walkthrough.)

### Notes

- The branch gaps in the two printer controllers are TypeScript decorator metadata, not untested logic.
- Story 002 is closed at the printer and gateway level; its TICKET audit event and the completed-batch check are carried by bolt 015.
- With this bolt the whole Dummy Integration Layer of Workbook Step 16 is in place: OrgaTEX, scales, scanner and printer.
