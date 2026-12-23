---
stage: plan
bolt: 015-ticket-printing
created: 2026-12-23T05:04:10Z
---

## Implementation Plan: ticket-printing (bolt 015)

### Objective

This bolt delivers Workbook Step 27 on the server: **Batch Complete → Generate Ticket → Dummy Printer → Print / Print Preview**.

- **Compose the weighing ticket** of a COMPLETE session.
  - Sources: the session's stored records and snapshots, plus configuration (story 001).
  - Content: the prototype's fields and a **real Code 128** barcode of the batch id.
- **Add the WeighingMS print action.** It sends the ticket through `PRINTER_GATEWAY` (bolt 005) and writes a TICKET audit event.
  - This carries story 002's TICKET event and its "the batch stays complete" check, which bolt 005 left to this bolt.
- **Mark a reprint** with `REPRINT` and the reprint time (story 003, Could priority).

No client files change. The Print button, the preview and Retry belong to bolt 016.

### Stories in scope

- **001-compose-ticket-from-records** (Must). Requirements: FR-18 AC2-AC4, T-06, NFR-15, IR-16, A-04.
- **003-reprint-ticket** (Could). Requirements: FR-18 AC5, BRD FR-28.
- Carried from **002** (bolt 005 plan, decision 3): the TICKET audit event, and "a printer fault leaves the batch complete" on a real session.

---

### 1. What will change?

#### 1. Ticket composition (`GET /api/station/sessions/:id/ticket`)

**Errors.** The session must be COMPLETE, otherwise `409 BATCH_INCOMPLETE` (the code bolt 014 added). An unknown session gives `404`.

**Data sources.** Nothing comes from the request; the route takes no body or query (story 001 AC3). Each field's source:
- **Batch, order, machine, shade:** the session's snapshot.
- **Operator name:** the records' operator.
- **Component lines:** the WeighingRecords (target, actual, result, supervisor), with the unit from the session component.
- **Date:** the session's `completedAt` (decision 6).
- **Header:** configuration.

**Layout.** A 32-column ticket, the width of a common 58 mm thermal printer (decision 4). The lines for B-24187, with the date taken from completion:

```
FCI DYEING — WEIGHING TICKET          ← header (configurable)
--------------------------------
BATCH   B-24187
ORDER   SO-9931
MACHINE JET-04
SHADE   Teal 4C
DATE    2026-12-23 10:57
OPER.   R. Karim
--------------------------------
COMPONENT      TGT     ACT
Blue RSPL   1240.0  1241.5 g
Red RB       386.0   385.4 g
Yellow RGB    94.0    94.2 g
Na2SO4      24.000  23.980 kg
Soda Ash     9.600   9.621 kg
--------------------------------
ALL WITHIN TOLERANCE
[CODE 128: B-24187]                   ← the barcode, then the batch id text
B-24187
```

**Formatting rules:**
- Values are shown in the component's unit: `g` with 1 decimal, `kg` with 3 decimals (decision 5).
- Integer milligram arithmetic, rounded half-up.
- Names longer than the column are cut to 11 characters, so nothing wraps (story 001 edge case).

**When any record is OVERRIDDEN,** the notice replaces "ALL WITHIN TOLERANCE":

```
TOLERANCE OVERRIDDEN:
 Soda Ash (SUP-01)
```

The notice has one line per OVERRIDDEN component, with the approving supervisor (decision 7).

**Short names** (decision 3):
- First, a WeighingMS short-name table, seeded from the prototype ticket.
- Otherwise, a naming rule: drop the brand prefix "Remazol" and the abbreviation "Brill.", so "Remazol Yellow RGB" becomes "Yellow RGB".

**Barcode** (decision 1): Code 128 encoding the batch id, drawn by `bwip-js`.
- The answer includes the barcode as **SVG** for the on-screen preview (bolt 016).
- The printer receives `{ symbology: 'CODE128', data }`, exactly as its contract from bolt 005 says. A real printer draws its own symbol from that data (A-04).

**Answer:** `200 { sessionId, batchId, header, lines[], barcode: { symbology, data, svg }, printed: { count, lastTicketId, lastPrintedAt } }`.

#### 2. The print action (`POST /api/station/sessions/:id/ticket/print`, no body)

1. Compose the ticket as above, then send `{ batchId, header, lines, barcode }` through `PRINTER_GATEWAY`.
2. **On `201`**, write an audit event in the session's trail and answer `201 { ticketId, receivedAt, reprint, content, ticket }`:
   - the first successful print writes `TICKET { ticketId, reprint: false }`;
   - each later one writes `TICKET_REPRINT { ticketId, reprintedAt }`.
3. **On `PRINTER_UNAVAILABLE`**, answer `503`:
   - no event is written and nothing in the session changes;
   - the session stays COMPLETE, and its write-back and records are untouched (D-13, story 002 AC2).
4. **A printer that rejects the ticket** (`VALIDATION_FAILED`) passes the error through as it is (bolt 005, decision 4).

**Concurrency.** Prints of one session are serialised by locking the session row for the print, so two quick presses can't both become "the original" (decision 8).

#### 3. Reprint (story 003)

**Rule.** A print is a reprint when an earlier print of the same session **succeeded**, that is, a TICKET event exists. So a first print that failed doesn't make the next successful one a reprint (story 003 edge case).

**Content.** A reprint ticket has the same lines, plus one line under the header: `*** REPRINT 2026-12-23 11:02 ***` (the reprint time, 32 characters). Everything else equals the original, because it is composed from the same records (story 003 AC2).

#### 4. Configuration

`TICKET_HEADER`, with the default `FCI DYEING — WEIGHING TICKET` (NFR-15: changeable without a code change; IR-16). It must be 1-80 characters with no control characters, the same limits the printer applies, and is checked at boot.

---

### 2. Which files will be created or modified?

**Tickets** (`server/src/modules/tickets/`, the new module the unit brief suggests)

| File | Change |
|---|---|
| `domain/ticket-layout.ts` | Pure functions: compose the lines from the records and snapshots, number formatting, short-name rule, truncation, override notice, reprint line |
| `domain/barcode.ts` | Code 128 via `bwip-js`: `toSvg(data)` (and PNG for the decode test) |
| `application/ticket.service.ts` | `compose(sessionId)`, `print(sessionId)`: guard on COMPLETE, read records, decide reprint, call the gateway, write the event |
| `infrastructure/short-name.repository.ts` | Reads the short-name table |
| `dto/ticket.dto.ts` | Ticket and print-result DTOs (Swagger) |
| `tickets.controller.ts` | The two routes, tagged "Station" |
| `tickets.module.ts` | Wiring; imports `PrinterGatewayModule` and what it needs from `WeighingModule` |

**Weighing** (small additions)

| File | Change |
|---|---|
| `weighing/domain/weighing-session.ts` | Event types `TICKET` and `TICKET_REPRINT` |
| `weighing/infrastructure/audit-event.repository.ts` | `append(sessionId, event)` (insert only) and `countByType` for the reprint rule |
| `weighing/infrastructure/session.repository.ts` | `lockForTicket(sessionId)` (row lock within a transaction) |
| `weighing/weighing.module.ts` | Export the repositories the tickets module reads |

**Database and seed**

| File | Change |
|---|---|
| `prisma/schema.prisma` + new migration | `ticket_short_name (dyestuff_code PK, short_name)` in the `weighingms` schema |
| `prisma/seed/training-scenario.json` + seed script | `weighingms.ticketShortNames`: DYE-1180 Blue RSPL, DYE-2204 Red RB, DYE-4471 Yellow RGB, AUX-0101 Na2SO4, AUX-0107 Soda Ash (from the prototype ticket) |

**Shared**

| File | Change |
|---|---|
| `shared/config/app-config.ts`, `.env.example` | `TICKET_HEADER` |
| `app.module.ts` | Import `TicketsModule` |
| `server/package.json` | `bwip-js` (dependency); `@zxing/library` and `pngjs` (+ types) as dev dependencies, used only by the decode test |

**Tests**

| File | Change |
|---|---|
| `tickets/domain/ticket-layout.spec.ts` | New: field mapping, number formatting (g/kg, rounding), short names (table, rule, fallback), truncation, override notice, reprint line, all lines ≤ 32 |
| `tickets/domain/barcode.spec.ts` | New: **round-trip decode**: `bwip-js` PNG → `pngjs` → ZXing `Code128Reader` → "B-24187"; the SVG has bars |
| `tickets/application/ticket.service.spec.ts` | New: reprint decision, failed print writes nothing, rejected ticket passes through |
| `server/test/ticket.api.spec.ts` | New Supertest suite, listed under section 5 |
| `server/test/architecture.spec.ts` | Extend: the tickets module never imports `dummy-printer` |
| Existing specs (config, seed, reset) | Adjusted for the new variable and table |

**Evidence** (Workbook Step 27)

| File | How |
|---|---|
| `evidence/STEP-27-printer-api.png` | The real print request and the printer's `201` (recording proxy, as in Step 26), plus `GET /api/_sim/printer/jobs` |
| `evidence/STEP-27-ticket.png` | The composed B-24187 ticket with its real barcode, rendered from the API answer (the station-UI preview follows in bolt 016) |
| `evidence/STEP-27-ticket-test.png` | The ticket test run |

### 3. Which requirements and stories are being implemented?

**Story 001**

| AC | Delivered by |
|---|---|
| AC1: all prototype fields; component lines like "Yellow RGB 94.0 94.2 g"; "ALL WITHIN TOLERANCE" or an override notice | `ticket-layout` + compose route |
| AC2: a real Code 128 that reads "B-24187", with the batch id text below | `bwip-js` + decode test; the batch id line under the barcode |
| AC3: every value from the records and configuration, none from the client | No input but the session id; extra body or query → 400 |
| AC4: incomplete → `409 BATCH_INCOMPLETE` | Guard in `compose` and `print` |
| Edge case: a long name is cut, with no wrap | Truncation test |

**Story 003**

| AC | Delivered by |
|---|---|
| AC1: second print → "REPRINT" + time; TICKET_REPRINT event | Reprint rule + line |
| AC2: otherwise identical content | Test compares the two tickets line by line |
| Edge case: first print failed → the next one is not a reprint | Rule counts only successful prints |

**Story 002 (carried)**

| AC | Delivered by |
|---|---|
| AC1: the TICKET audit event | Print action |
| AC2: printer fault → 503, batch stays complete, consumption unaffected | API test checks the session, write-back and postings after a 503 |
| AC3: Retry → 201 | API test |

**Requirement FR-18:** AC1 through the gateway, AC2-AC4 by story 001, AC5 by story 003. NFR-15 is met by `TICKET_HEADER`.

### 4. Which APIs are involved?

| Method | Path | Result |
|---|---|---|
| GET | `/api/station/sessions/:id/ticket` | 200 ticket · 404 · 409 `BATCH_INCOMPLETE` |
| POST | `/api/station/sessions/:id/ticket/print` | 201 receipt + ticket · 404 · 409 `BATCH_INCOMPLETE` · 503 `PRINTER_UNAVAILABLE` · 400 on any body |
| POST | `/api/tickets` (Dummy Printer, bolt 005) | Called by the adapter; unchanged |

No PUT, PATCH or DELETE, so constraint C-01's guard test still holds.

### 5. How will this be tested?

| Level | What |
|---|---|
| **Unit: layout** | B-24187 actuals give exactly the lines above. Further cases: g/kg formatting and half-up rounding; short names from the table, from the rule, and unchanged when neither applies; long names cut to 11 characters; override notice with supervisor; reprint line; no line over 32 characters |
| **Unit: barcode** | Round-trip decode of "B-24187" (and a mixed-case id) with ZXing, an independent decoder; the SVG is well-formed and has bars |
| **Unit: service** | First success → TICKET; later success → TICKET_REPRINT; `PRINTER_UNAVAILABLE` → no event; `VALIDATION_FAILED` passed through |
| **Supertest (real database + Dummy Printer)** | See below |
| **Gate** | `npm run check` green; `npm run test:process` still 3/3; coverage: tickets domain 100% branches, server ≥ 80% |

The Supertest suite covers:
- compose `409` on an ACTIVE session, and `404`;
- compose `200` with the exact lines and a decodable barcode;
- print `201`, with the job in `GET /api/_sim/printer/jobs` and a TICKET event;
- printer fault → `503`, with the session still COMPLETE, the write-back and postings unchanged, and no event;
- restore → `201` that is not a reprint;
- a second print → REPRINT with a TICKET_REPRINT event and otherwise equal lines;
- an override run → the notice;
- a header changed by configuration;
- a body or query on either route → `400`;
- two prints at the same moment → one original and one reprint.

---

### Dependencies

- **Bolt 014:** COMPLETE sessions, the records by batch, the audit trail, and `BATCH_INCOMPLETE`.
- **Bolt 005:** the Dummy Printer, `PRINTER_GATEWAY` and `PRINTER_UNAVAILABLE`.
- **New npm packages:** `bwip-js` (MIT, no dependencies, works in Node and the browser). Dev only: `@zxing/library` (Apache-2.0) and `pngjs` (MIT) for the decode test.

### Technical approach

- **Composition is a pure function** of (session snapshot, records, components, short names, header, print time). It is unit-tested without a database; the service only loads the data and records the outcome.
- **The printer contract stays generic** (bolt 005, decision 1). The ticket's layout lives in WeighingMS, so a change of layout never touches the printer.

### Decisions to approve (raised by this plan)

1. **Barcode library:** I recommend `bwip-js`. It is a widely used pure-JS encoder with no dependencies, outputs SVG in Node and the browser, and is MIT-licensed.
   - Alternatives: `jsbarcode` needs a DOM or canvas in Node; a hand-written Code 128 encoder (about 150 lines) is more code to own.
   - The decode test uses ZXing, a separate decoder, so the test does not trust the encoder.
   - The story says "an ADR if relevant". I don't think one is needed: the choice sits behind one small function and is easy to change.
2. **The barcode is sent to the printer as data, not as an image.** WeighingMS gives the SVG to the preview only. This keeps bolt 005's printer contract unchanged; a real printer language draws Code 128 itself (A-04, T-06).
3. **Short names:** a seeded WeighingMS table first, then the naming rule.
   - The prototype's "Na2SO4" for *Sodium Sulphate* can't come from any naming rule, so a table is the only way to match the prototype ticket.
   - The rule covers the other dyes, for example Navy RGB and Black B.
   - Alternative: the rule only, which would print "Sodium Sulph".
4. **Ticket width: 32 columns** (a common 58 mm thermal printer). The requirements give no width (Q18 is open). The prototype's ticket fits; names are cut at 11 characters.
5. **Number format** follows the prototype: g with 1 decimal (`1241.5 g`), kg with 3 decimals (`23.980 kg`), each in the component's unit.
6. **The ticket's DATE is the batch's completion time,** not the print time, so the original and the reprint show the same date (story 003 AC2). The reprint line carries the print time. Times use the station's local time zone (the server runs at the station).
7. **Override notice text:** `TOLERANCE OVERRIDDEN:` followed by one line per component, `<short name> (<supervisor id>)`. The requirements ask only for "an override notice listing the OVERRIDDEN components"; adding the supervisor id puts the approval on the paper.
8. **A print locks its session row while it runs,** so simultaneous presses give one original and one reprint, never two originals.
   - The lock is held for at most the printer timeout (2 s), on one session only.
   - A failed print leaves no trace in the session (an error log line only), the same as the scale and scanner faults.
9. **Content scope follows FR-18 and the prototype ticket.** The unit brief also lists lot, result, start time and total dispensed, but story 001 AC1, FR-18 and the prototype don't. I'll leave them out rather than invent ticket content; they can be added once FCI answers Q18.

### Out of scope

- **Bolt 016:** the Print ticket key (F1), the preview, "Printer unavailable" with Retry, the "Reprint ticket" label, and the PRINTER strip dot.
- **Deferred:** reprint from a history screen (story 003, out of scope). Physical printer layout and commands (A-04).

### Acceptance criteria (for this bolt)

- [ ] The B-24187 ticket has every prototype field and the component lines shown above, and its barcode decodes to "B-24187".
- [ ] Composing an incomplete batch gives `409 BATCH_INCOMPLETE`; the ticket takes nothing from the client.
- [ ] Print gives `201` through the Dummy Printer, with a TICKET audit event.
- [ ] A printer fault gives `503 PRINTER_UNAVAILABLE` while the batch stays complete and its write-back is untouched; Retry gives `201`.
- [ ] A second successful print is marked REPRINT with its time and a TICKET_REPRINT event; its other content is identical.
- [ ] The header can be changed by configuration (`TICKET_HEADER`).
- [ ] Evidence: `STEP-27-printer-api.png`, `STEP-27-ticket.png`, `STEP-27-ticket-test.png`.
- [ ] `npm run check` passes; the tickets domain has 100% branch coverage and the server ≥ 80%.
