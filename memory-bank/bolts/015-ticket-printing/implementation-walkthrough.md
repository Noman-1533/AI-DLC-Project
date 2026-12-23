---
stage: implement
bolt: 015-ticket-printing
created: 2026-12-23T05:27:43Z
---

## Implementation Walkthrough: ticket-printing (bolt 015)

### Summary

**A completed batch now has a weighing ticket.** `GET /api/station/sessions/:id/ticket` composes it from the session's snapshot, its stored records, the seeded short names and the configured header, and nothing from the client.

- The ticket is 32 columns wide and reproduces the prototype ticket line for line, including "Yellow RGB 94.0 94.2 g".
- Its barcode is a real Code 128 of the batch id: a test decodes it back to "B-24187" with ZXing.

**Printing goes through `PRINTER_GATEWAY`.** `POST /api/station/sessions/:id/ticket/print` answers `201` with the printer's ticket id and preview.

- The first successful print writes a TICKET audit event.
- Every later print starts with `*** REPRINT <time> ***` and writes TICKET_REPRINT; the rest of the ticket is unchanged.
- A printer fault answers `503 PRINTER_UNAVAILABLE` and changes nothing: the session row is byte-for-byte the same, the write-back is untouched and no event is written. Retry is the same call.
- Prints of one session are serialised, so two presses at once give one original and one reprint.

No client files changed. The gate passes with 761 server tests (50 new) and 229 client tests.

### Structure Overview

- **Tickets module** (`modules/tickets`, new; unit 005):
  - A pure **layout** function: (session snapshot, records, short names, completion time, optional reprint time) → text lines.
  - A **barcode** function: `bwip-js` Code 128 → SVG for the preview. The printer gets only `{ symbology, data }`, as in bolt 005.
  - A **service** that loads, guards on COMPLETE, prints and records.
  - A **controller** with the two routes.
  - The module reads the weighing context only through the repositories `WeighingModule` now exports, and prints only through the `PRINTER_GATEWAY` port. An architecture test guards both.
- **Weighing** (small additions):
  - the event types `TICKET` and `TICKET_REPRINT`;
  - `AuditEventRepository.withTicketLock`, which locks the session row, counts the earlier TICKET events, runs the print, and appends the event in the same transaction;
  - `listTicketPrints`;
  - `WeighingRecordRepository.findBySessionWithPeople`.
- **Short names** (plan decision 3): a new table `weighingms.ticket_short_name`, seeded from `weighingms.ticketShortNames` in the training scenario with the five names on the prototype ticket. Any other component uses the naming rule.

### Completed Work

**Tickets** (new)
- [x] `server/src/modules/tickets/domain/ticket-layout.ts`:
  - `ticketLines`, `shortName`, `formatQuantity`, `formatDateTime`, `reprintLine`;
  - width 32, name column 11.
- [x] `server/src/modules/tickets/domain/barcode.ts`: `barcodeOptions` (shared by the preview SVG and the decode test) and `barcodeSvg`.
- [x] `server/src/modules/tickets/application/ticket.service.ts`:
  - `compose`, `print`;
  - `404 SESSION_NOT_FOUND`, and `409 BATCH_INCOMPLETE` with the confirmed count;
  - a warn log line (batch, error code) on a failed print.
- [x] `server/src/modules/tickets/infrastructure/short-name.repository.ts` and `short-name-master.loader.ts` (idempotent seed load).
- [x] `server/src/modules/tickets/dto/ticket.dto.ts`: `TicketDto`, `PrintResultDto`, and `NoInputDto`, an empty DTO so any body or query field gives `400` (story 001 AC3).
- [x] `server/src/modules/tickets/tickets.controller.ts`: `GET …/ticket` and `POST …/ticket/print`, tagged "Station: ticket".
- [x] `server/src/modules/tickets/tickets.module.ts`.

**Weighing**
- [x] `domain/weighing-session.ts`: `TICKET` and `TICKET_REPRINT`.
- [x] `infrastructure/audit-event.repository.ts`: `withTicketLock` (`SELECT … FOR UPDATE` on the session row; transaction timeout 15 s) and `listTicketPrints`.
- [x] `infrastructure/weighing-record.repository.ts`: `findBySessionWithPeople`.
- [x] `weighing.module.ts`: exports `SessionRepository`, `WeighingRecordRepository` and `AuditEventRepository`.

**Database, seed, configuration**
- [x] `server/prisma/schema.prisma` and migration `20261223050802_weighingms_ticket_short_name`: the `TicketShortName` table.
- [x] `server/prisma/seed/training-scenario.json`: `weighingms.ticketShortNames` (DYE-1180 Blue RSPL, DYE-2204 Red RB, DYE-4471 Yellow RGB, AUX-0101 Na2SO4, AUX-0107 Soda Ash).
- [x] `server/src/shared/training-scenario/training-scenario.ts`: the type, plus validation (unique code; 1-11 printable ASCII characters, no outer spaces).
- [x] `server/prisma/seed.ts`: loads the short names. The dev database has been seeded; this is idempotent and nothing was reset.
- [x] `server/src/shared/config/app-config.ts` and `.env.example`: `TICKET_HEADER`.
  - Default: `FCI DYEING — WEIGHING TICKET`.
  - Checked at boot: 1-80 characters, no control characters.
- [x] `server/src/app.module.ts`: imports `TicketsModule`.
- [x] `server/package.json`:
  - dependency `bwip-js` ^4.11.4 (MIT);
  - dev dependencies `@zxing/library` ^0.23.0 (Apache-2.0), `pngjs` ^7 and `@types/pngjs` (MIT), used only by the decode test.

**Tests**
- [x] `tickets/domain/ticket-layout.spec.ts` (new, 27 tests together with the barcode spec):
  - the exact B-24187 ticket;
  - the override notice, also with a missing supervisor id;
  - the reprint line and the "otherwise identical" rule;
  - several operators;
  - cutting long values and long names;
  - short names from the table and from the rule;
  - g/kg formatting with half-up rounding;
  - date formatting with time zones.
- [x] `tickets/domain/barcode.spec.ts` (new):
  - "B-24187", "B-24188", a mixed-case id with symbols, and "TKT-000001" decoded by ZXing as `CODE_128`;
  - the SVG has bars and differs per value.
- [x] `tickets/application/ticket.service.spec.ts` (new, 7):
  - TICKET, then TICKET_REPRINT;
  - three kinds of failure, none of which records anything;
  - compose's last print;
  - an ACTIVE session prints nothing.
- [x] `test/ticket.api.spec.ts` (new, 8; real database, Dummy Printer and OrgaTEX):
  - the exact B-24187 ticket with a valid SVG;
  - 409 and 404;
  - a body or query gives 400 and prints nothing;
  - the override notice after a real supervisor override;
  - print 201 with the job equal to the composed ticket, and the TICKET event;
  - a printer fault gives 503 with the session row identical, no event and one posting; Retry gives 201 and is not a reprint;
  - a reprint with TICKET_REPRINT and identical lines;
  - two prints at once give one original and one reprint.
- [x] `test/ticket-header.api.spec.ts` (new, 1): `TICKET_HEADER` changes the header on the ticket and on the printed preview.
- [x] `test/architecture.spec.ts` (+1): the tickets module's import rule.
- [x] `test/seed-scenario.spec.ts` (+2): the seeded short names and the validation.
- [x] `src/shared/config/app-config.spec.ts` (+4): the default, the environment value, and the two refusals.

### Key Decisions (as approved, with what the code does)

1. **`bwip-js` for Code 128:** the SVG goes to the preview and the data to the printer. The decode test uses ZXing, so the test does not rely on the encoder itself.
2. **The ticket's DATE is the completion time.** It uses the station's local time zone; the layout accepts an explicit zone, which the unit tests use.
3. **Short names come from the table first, then the rule.** Unconfigured "Sodium Sulphate" would print "Sodium Sulp" (11 characters).
4. **Reprint means an earlier print succeeded.** Only TICKET events count, so a failed print never turns the next one into a reprint. `GET …/ticket` returns the ticket without a reprint line, plus `printed.count`, so bolt 016 can label the key "Reprint ticket".

### Deviations from Plan

1. **The print lock lives in `AuditEventRepository.withTicketLock`,** not in a new `SessionRepository.lockForTicket`.
   - The lock, the count of earlier prints and the event insert have to be in one transaction, and that transaction only touches the session row's lock and the audit table.
   - `SessionRepository` is unchanged.
2. **The header test is in its own file** (`ticket-header.api.spec.ts`). Nest reads the environment once, when the config module is first loaded, so a second app in the same file kept the old header.
3. **The operator line lists every distinct operator of the records, in seq order.** For B-24187 that is just "R. Karim". The plan said "the records' operator" without covering a batch resumed by someone else.
4. **TICKET and TICKET_REPRINT events carry the session's operator.** The print call has no body, so it doesn't say who pressed F1. The UI bolt can add the operator if FCI asks for it.

### Dependencies Added

- [x] `bwip-js` (runtime), `@zxing/library`, `pngjs`, `@types/pngjs` (dev).

### Findings for bolt 016 (station UI)

- **Preview:** draw `ticket.header`, `ticket.lines` and `ticket.barcode.svg`, with the batch id under the barcode.
  - The print answer includes the printed ticket, so a reprint's preview shows its REPRINT line without a second request.
- **Print key:** "Print ticket (F1)" when `printed.count` is 0, "Reprint ticket" after that.
  - A `503` shows "Printer unavailable" and a Retry, which repeats the same call.
