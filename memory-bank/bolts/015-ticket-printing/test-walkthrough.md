---
stage: test
bolt: 015-ticket-printing
created: 2026-12-23T06:04:20Z
---

## Test Report: ticket-printing (bolt 015)

### Summary

- **Tests:**
  - Server: 762/762 pass in 51 suites, 51 more than bolt 014.
  - Client: 229/229 pass (unchanged).
  - Process: `npm run test:process` passes 3/3 (unchanged; includes restart while the write-back is pending).
- **Coverage (server, `npm run test:cov`):** 99.41% statements, 87.69% branches, 99.40% functions, 99.67% lines.
  - **Tickets domain** (`ticket-layout.ts`, `barcode.ts`): **100% on all four measures**, meeting the plan's target of 100% domain branches.
  - **Tickets application, DTOs and infrastructure:** 100% lines.
- **Quality gate:** `npm run check` passes (Prettier, ESLint type-aware, TypeScript, Jest, Vitest).
- **Defects:** none in the product code. In this stage I added two tests to close coverage gaps, and corrected one piece of evidence (Issues Found).
- **Evidence (Workbook Step 27):**
  - `evidence/STEP-27-ticket.png`: the composed B-24187 ticket of the first print, and the reprint, each with its real Code 128; plus the TICKET and TICKET_REPRINT events.
  - `evidence/STEP-27-printer-api.png`: the real `POST /api/tickets` sent by WeighingMS (captured by a recording proxy) and the `201`; the printer-fault `503` with the session still COMPLETE and the write-back CONFIRMED; the printer's jobs.
  - `evidence/STEP-27-ticket-test.png`: the 44 ticket tests, all passing.
  - `evidence/STEP-27-ticket.json`: all raw data.

### Test Files

New in this bolt (44 tests):

- [x] `server/src/modules/tickets/domain/ticket-layout.spec.ts` (22):
  - the exact prototype ticket for B-24187;
  - the override notice, including a record without a supervisor id;
  - the reprint line and "otherwise identical";
  - several operators, and long values cut to 32 columns;
  - the "Sequestering Agent" edge case;
  - short names from the table and from the rule, including the fallback when the rule leaves nothing (added in this stage);
  - 11 quantity cases (g and kg, rounding half up);
  - dates across time zones and the year boundary.
- [x] `server/src/modules/tickets/domain/barcode.spec.ts` (5):
  - ZXing decodes "B-24187" as `CODE_128`, and round-trips three other values;
  - the preview SVG has bars and differs per value.
- [x] `server/src/modules/tickets/application/ticket.service.spec.ts` (7):
  - TICKET, then TICKET_REPRINT;
  - printer unavailable, ticket rejected and unexpected errors are passed through and record nothing;
  - the last print in compose;
  - an ACTIVE session prints nothing.
- [x] `server/test/ticket.api.spec.ts` (8; real database, Dummy Printer and OrgaTEX):
  - compose returns the exact ticket and a valid SVG;
  - 409 `BATCH_INCOMPLETE` (compose and print) and 404;
  - a body or query gives 400 and nothing is printed;
  - the override notice after a real supervisor override;
  - print gives 201, the printer's job equals the composed ticket, and a TICKET event is written;
  - a fault gives 503: the session row is identical, no event is written, still one OrgaTEX posting; Retry gives 201 and is not a reprint;
  - a reprint gives TICKET_REPRINT with identical lines, and the preview has no REPRINT line;
  - two simultaneous prints give one original and one reprint.
- [x] `server/test/ticket-header.api.spec.ts` (1): `TICKET_HEADER` changes the ticket and the printed header.
- [x] `server/test/ticket-short-name.db.spec.ts` (1, **added in this stage**): the seed loader adds, renames and removes short names, and is idempotent. Afterwards the seed is restored; the suite runs `--runInBand`, so no other file sees the change.

Extended: `architecture.spec.ts` (+1, the tickets module's imports), `seed-scenario.spec.ts` (+2), `app-config.spec.ts` (+4). Every earlier suite passes unchanged, including the C-01 guard (no PUT, PATCH or DELETE).

### Acceptance Criteria Validation

**Story 001: compose the ticket from the records**
- ✅ **AC1, every field, with header, component lines in their units, and the result:** the header (configurable), Batch, Order, Machine, Shade, Date, Operator, one line per component (e.g. `Yellow RGB     94.0    94.2 g`), and "ALL WITHIN TOLERANCE" or the override notice. Shown by unit and API tests, and `STEP-27-ticket.png`.
- ✅ **AC2, a real Code 128 that reads "B-24187", with the batch id below:** shown by the ZXing round-trip test and the evidence image.
- ✅ **AC3, every value from the records and configuration:** the routes take no input (400 otherwise). The printer's job equals the composed ticket, so nothing else was added on the way.
- ✅ **AC4, incomplete → `409 BATCH_INCOMPLETE`:** API test.
- ✅ **Edge case, a long name is cut, with no wrap:** unit test.

**Story 003: reprint (Could)**
- ✅ **AC1, "REPRINT" and the time; a TICKET_REPRINT event:** API test and evidence.
- ✅ **AC2, otherwise identical:** API test (line by line) and evidence.
- ✅ **Edge case, a first print that failed doesn't make the next a reprint:** API test.

**Story 002 (carried from bolt 005)**
- ✅ **AC1, the TICKET audit event:** API test and evidence.
- ✅ **AC2, fault → 503, the batch stays complete, consumption unaffected:** API test (session row identical, one posting) and evidence (COMPLETE, CONFIRMED).
- ✅ **AC3, Retry → 201:** API test.

**FR-18 and NFR-15**
- ✅ AC1-AC4, and AC5 (Could).
- ✅ NFR-15: the ticket header is changeable without a code change.

**Bolt expected outcome**
- ✅ The B-24187 ticket has every prototype field, and its barcode decodes to "B-24187".
- ✅ Print → 201 through the Dummy Printer; a printer fault → 503 with the batch still complete.
- ✅ The second print is marked REPRINT.

**Workbook Step 27:** ✅ `STEP-27-ticket.png`, `STEP-27-printer-api.png`, `STEP-27-ticket-test.png`. The same preview on the station screen comes with bolt 016.

### Issues Found

1. **Coverage gaps, closed in this stage:**
   - The short-name seed loader had 0% coverage, because only `npm run db:seed` runs it, through a child process. A DB test now covers it.
   - The short-name rule's fallback (a name the rule would empty) was untested; a unit test now covers it.
   - The tickets domain is now at 100% branches.
2. **Evidence corrected before saving.** My first capture of the printer fault called the print route after the recording proxy had already closed. That gave a 503 for a connection failure ("fetch failed"), not for the printer fault.
   - The fault case now runs inside the capture, with the proxy up. The 503 is the printer's own ("HTTP 503"), and the image shows that one.
   - This was a mistake in the capture script, not in the product.
3. **Branch coverage of the controller and DTOs** (75%) comes from decorator metadata, as in bolts 007-014.

### Notes

- **Ticket times use the station's local time zone,** as approved (plan decision 6). The evidence shows 12:01, the time of the capture on this machine.
- **The printer's own text preview** (`content`) shows the barcode as the marker `[CODE 128: B-24187]`, as built in bolt 005. The scannable symbol is the SVG for the screen preview. A real printer draws its own symbol from `{ symbology, data }` (A-04).
