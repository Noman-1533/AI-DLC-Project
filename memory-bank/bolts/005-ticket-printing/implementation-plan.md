---
stage: plan
bolt: 005-ticket-printing
created: 2026-11-06T13:58:08Z
---

## Implementation Plan: ticket-printing (bolt 005)

### Objective

Complete the Dummy Integration Layer (Workbook Step 16) with the **Dummy Printer**:

- `POST /api/tickets`: accepts a print-ready ticket, stores the print job and returns `201` with a ticket id and the rendered content for preview (DB-5);
- printer status for the status strip, and a training-only fault switch (DB-6);
- `PRINTER_GATEWAY` + `DummyPrinterAdapter` over HTTP (SC-1), mapping failures to `503 PRINTER_UNAVAILABLE`.

The WeighingMS-side "print the composed ticket" action is **not** in this bolt: it needs ticket composition (story 005/001) and is wired in bolt 015 (bolt objective). This is a training contract and makes no claim about the real ticket printer (A-04).

### Stories in scope

- **002-print-ticket-via-printer** (Must): FR-18 AC1, FR-20 AC3 and AC6, DB-5, DB-6 (printer), D-13, IR-16, IR-18, A-04

---

### 1. What will change?

1. **Dummy Printer** (new module `modules/dummy-printer`, the name the unit brief suggests)
   - `POST /api/tickets` with a print-ready ticket (decision 1):
     ```json
     {
       "batchId": "B-24187",
       "header": "FCI DYEING — WEIGHING TICKET",
       "lines": ["Batch    B-24187", "Order    SO-9931", "..."],
       "barcode": { "symbology": "CODE128", "data": "B-24187" }
     }
     ```
   - It answers `201 { ticketId, batchId, receivedAt, content }`. `content` is the rendered preview as plain text: the header, the lines in order, then a barcode marker line and the barcode text below it (decision 2).
   - Each accepted ticket is stored as a print job. Printing the same ticket twice makes two jobs with two ticket ids (story edge case: "Print pressed twice → two jobs").
   - `ticketId` is `TKT-` + a 6-digit sequence (`TKT-000001`), restarting at 1 after the training reset.
   - `GET /api/printer/status` returns `{ online }`.
2. **Training-only controls** (under `/api/_sim/printer`)
   - `POST /api/_sim/printer/fault { "unavailable": boolean }` and `GET /api/_sim/printer/fault`. The body follows the story (`unavailable`, like the OrgaTEX fault).
   - While unavailable: `POST /api/tickets` answers `503 PRINTER_UNAVAILABLE` and stores nothing; status answers 200 `{ online: false }`.
   - `GET /api/_sim/printer/jobs` lists the stored jobs (`ticketId`, `batchId`, `receivedAt`, `content` and the ticket as received), for evidence (story technical note, WB-27).
   - The training reset sets the printer online, clears the jobs and restarts the ticket sequence; it joins the reset as `printer`.
3. **Printer gateway** (new module `modules/printer-gateway`)
   - `PrinterGateway`: `printTicket(ticket) → { ticketId, batchId, receivedAt, content }` and `getStatus() → { online }`; token `PRINTER_GATEWAY`.
   - `DummyPrinterAdapter` over HTTP, configured from `PRINTER_BASE_URL` and `PRINTER_TIMEOUT_MS`.
   - Error mapping (decision 4): a network error, timeout, 5xx or malformed reply → `503 PRINTER_UNAVAILABLE`; a `400 VALIDATION_FAILED` from the printer → `VALIDATION_FAILED` (the ticket itself is wrong, so retrying can't help).
   - The adapter keeps no state and does not retry on its own. Retry is the operator's action (story AC3), wired in bolt 015.
4. **New error code** `PRINTER_UNAVAILABLE` (503). It is already listed in the API conventions and FR-20 AC6.

### 2. Which files will be created or modified?

**Shared**

| File | Change |
|---|---|
| `server/src/shared/errors/domain-error.ts` | Add `PRINTER_UNAVAILABLE` 503 |
| `server/src/shared/config/app-config.ts` | Add `PRINTER_BASE_URL` (default `http://localhost:<PORT>/api`) and `PRINTER_TIMEOUT_MS` (default 2000) |
| `.env.example` | Document the two new variables |

**Dummy printer** (`server/src/modules/dummy-printer/`, new)

| File | Change |
|---|---|
| `dummy-printer.service.ts` | Online flag, print jobs, ticket sequence, rendering, reset |
| `ticket-render.ts` | Turns a print-ready ticket into the plain-text preview |
| `dummy-printer.controller.ts` | `POST /api/tickets`, `GET /api/printer/status`; tagged "Dummy Printer (training)" |
| `dummy-printer-sim.controller.ts` | Fault and jobs; tagged training-only |
| `dto/printer.dto.ts` | Ticket request, barcode, print result, status, fault, job list |
| `dummy-printer.module.ts` | Registers the above; joins the training reset as `printer` |

**Gateway** (`server/src/modules/printer-gateway/`, new)

| File | Change |
|---|---|
| `printer.gateway.ts` | Port, types, `PRINTER_GATEWAY` |
| `dummy-printer.adapter.ts` | HTTP adapter |
| `printer-gateway.module.ts` | Binding |
| `server/src/app.module.ts` | Import `DummyPrinterModule` and `PrinterGatewayModule` |

**Tests**

| File | Change |
|---|---|
| `server/test/dummy-printer.api.spec.ts` | New: Supertest for tickets, status, fault, jobs, reset, validation, Swagger |
| `server/test/printer-gateway.api.spec.ts` | New: the gateway over real HTTP: print, status, fault, retry, unreachable |
| `server/src/modules/printer-gateway/dummy-printer.adapter.spec.ts` | New: URLs, body, error mapping |
| `server/src/modules/dummy-printer/ticket-render.spec.ts` | New: rendering rules |
| `server/test/architecture.spec.ts` | Extend: only `app.module.ts` imports `dummy-printer`; the printer gateway never uses the database |
| `server/test/dummy-orgatex-sim.api.spec.ts` | Reset now also names `printer` |

**Evidence and docs**

| File | Change |
|---|---|
| `evidence/STEP-16-printer-api.txt` | New: live run of every printer endpoint against the dev server |
| `README.md` | Printer endpoints, controls and the two new modules |

No client files change.

### 3. Which requirements and stories are being implemented?

| Story / AC | Delivered by |
|---|---|
| **002** AC1: ticket sent through `PRINTER_GATEWAY` → `DummyPrinterAdapter` → `POST /api/tickets` → `201` with ticketId and rendered content | Dummy Printer + gateway. **The TICKET audit event is written by the WeighingMS print action in bolt 015** (decision 3) |
| **002** AC2: fault `{unavailable: true}` → `503 PRINTER_UNAVAILABLE`; batch stays complete; consumption unaffected | Printer fault + adapter mapping. The printer has no access to batches or consumption, which a test shows (OrgaTEX postings and batch status unchanged). The "batch stays complete" check on a real session is in bolt 015 |
| **002** AC3: fault cleared → Retry → `201` | Gateway test: fail under the fault, succeed after restore |
| **002** AC4: printer status through the gateway → online/offline for the strip | `getStatus` |
| **002** edge: print pressed twice → two jobs | No de-duplication; two ticket ids |
| Training-only rule (DB-6) | Architecture test |

### 4. Which APIs are involved?

| Method | Path | Kind | Result |
|---|---|---|---|
| POST | `/api/tickets` | Training contract | 201 `{ ticketId, batchId, receivedAt, content }` · 400 `VALIDATION_FAILED` · 503 `PRINTER_UNAVAILABLE` |
| GET | `/api/printer/status` | Training contract | 200 `{ online }` |
| GET / POST | `/api/_sim/printer/fault` | Training-only | 200 `{ unavailable }` · 400 |
| GET | `/api/_sim/printer/jobs` | Training-only | 200 `{ items }` |
| POST | `/api/_sim/reset` | Training-only (existing) | Now reports `["orgatex", "scales", "scanner", "printer"]` |

**Ticket validation** (decision 2): `batchId` 1-64 characters; `header` 1-80 characters; `lines` 1-100 entries of 0-80 characters each (an empty string is a blank line); no control characters anywhere (line breaks come from the line list, not from the text); `barcode.symbology` must be `CODE128`; `barcode.data` 1-64 printable ASCII characters (Code 128 encodes ASCII). Unknown fields are rejected, like every other body.

### 5. How will this be tested?

| Level | What |
|---|---|
| **Unit: rendering** | Header, lines in order, blank lines kept, barcode marker and barcode text last; UTF-8 text (the em dash in the header) kept |
| **Supertest: Dummy Printer** | 201 with id, batch, time and preview; job stored and listed; twice → two jobs, `TKT-000001` and `TKT-000002`; status online; fault → 503 `PRINTER_UNAVAILABLE` and nothing stored, status offline; restore → 201; fault read-back; reset restores online, empties jobs, restarts the sequence; invalid bodies → 400 (missing fields, empty lines list, too long, control characters, wrong symbology, non-ASCII barcode, extra fields); printer fault leaves OrgaTEX batch status and postings unchanged; Swagger tags |
| **Gateway over HTTP** | `PRINTER_GATEWAY` → `DummyPrinterAdapter` from config; print → receipt; status online, offline under the fault; print under the fault → `PRINTER_UNAVAILABLE`; retry after restore → 201 with a new ticket id; unreachable host → `PRINTER_UNAVAILABLE` |
| **Unit: adapter** | Stubbed fetch: URLs, method and JSON body; 201 receipt checked; 400 → `VALIDATION_FAILED`; 503, other 5xx, network error, timeout, invalid JSON, malformed receipt → `PRINTER_UNAVAILABLE` |
| **Architecture** | The rules above |
| **Gate** | `npm run check` green |

---

### Dependencies

- **Bolt 001:** the platform, error envelope, Swagger and config.
- **Bolt 002:** the training reset registry.
- **No new npm packages.** No Code 128 encoder is needed yet: the dummy only carries the barcode data. The encoder is chosen with ticket composition in bolt 015.

### Technical approach

- **The dummy follows the scanner's pattern:** an in-memory online flag and job list behind a controller, the training controls in a separate controller, and an HTTP adapter like the scale and scanner ones.
- **The printer gets a print-ready document, not a weighing session.** It knows nothing about records or batches beyond the batch id it is given, so a printer failure can't affect a batch (D-13).

### Decisions to approve (raised by this plan)

1. **The printer accepts a print-ready ticket:** `batchId`, `header`, `lines` (text lines) and `barcode` (`CODE128` + data). DB-5 says "accepts the ticket" and the story says the dummy accepts any ticket payload. Composing the lines from the records (Batch, Order, Machine, Shade, Date, Operator, component lines, result) is story 005/001 in bolt 015. Keeping the printer's input generic means bolt 015 can change the ticket layout without changing the printer.
2. **Preview and limits:** `content` is plain text: the header, the lines, then `[CODE 128: B-24187]` and the batch id text below. The 80-character line limit, the 100-line limit and the 1-64 barcode characters are training limits I've chosen; the requirements give none. The scannable barcode image is drawn when the preview is shown (bolt 015/016), not by the dummy.
3. **Story 002 is delivered at the printer and gateway level here.** The TICKET audit event (AC1) and "the batch stays complete" on a real session (AC2) belong to the WeighingMS print action, which needs a composed ticket and is wired in bolt 015 with story 005/001 (as bolt 005's objective already says). Story 002 is marked complete with this bolt; those two checks are listed as carried by bolt 015.
4. **A ticket the printer rejects (400) is `VALIDATION_FAILED`, not `PRINTER_UNAVAILABLE`.** Retrying would never help, so it must not look like a printer outage. Everything else that fails is `PRINTER_UNAVAILABLE`.
5. **Print jobs are kept in memory** and cleared by the training reset or a restart. The unit brief leaves "PostgreSQL or in-memory" to Construction; the jobs are only training evidence, and the scanner log works the same way.
6. **New configuration:** `PRINTER_BASE_URL` and `PRINTER_TIMEOUT_MS` (default 2 000 ms, like OrgaTEX: printing is a write, not a 10 Hz poll). A print that times out may still have printed; a retry then makes a second job, which the story's edge case allows.

### Out of scope (later bolts)

- Ticket composition, the Code 128 encoder, the WeighingMS print action and the TICKET audit event: bolt 015 (story 005/001).
- Reprint marking: story 005/003 (bolt 015).
- Print button, preview, "Printer unavailable" + Retry and the PRINTER strip dot: station UI bolts.

### Acceptance criteria (for this bolt)

- [ ] `POST /api/tickets` → 201 with `ticketId`, `batchId`, `receivedAt` and the rendered preview; the job is stored and listed
- [ ] Printer fault → `503 PRINTER_UNAVAILABLE`, nothing stored, status offline; restore → 201 again; OrgaTEX data untouched
- [ ] Through `PRINTER_GATEWAY`: print, status, `PRINTER_UNAVAILABLE` under the fault, retry succeeds after restore
- [ ] Invalid ticket → `400 VALIDATION_FAILED`
- [ ] `/api/_sim/reset` restores the printer; production code never calls `/api/_sim` (architecture test)
- [ ] Swagger documents every endpoint, with the simulation endpoints marked training-only
- [ ] `npm run check` green; server coverage ≥ 80%
