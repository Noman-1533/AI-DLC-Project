---
unit: 005-ticket-printing
intent: 001-assisted-weighing-station
phase: inception
status: complete
unit_type: backend
default_bolt_type: simple-construction-bolt
created: '2026-11-04T12:04:35Z'
updated: '2026-11-04T12:19:48Z'
---

# Unit Brief: Ticket & Printing

## Purpose

Turn a completed weighing session into a **batch ticket**, and deliver it to the printer through `PRINTER_GATEWAY`. The **Dummy Printer API** stands in for the real ticket printer (A-04).

## Scope

### In Scope
- **Ticket composition** from confirmed records:
  - batch, order, machine, shade;
  - component lines (code, name, lot, actual, target, result);
  - operator, start and complete times;
  - total dispensed;
  - a configurable header (NFR-15, IR-16);
  - a Code 128 barcode encoding the batch id (T-06), real and scannable, not decoration.
- **Dummy Printer API:** `POST /api/tickets` → `201` with ticketId + rendered content for preview (DB-5); printer status; fault switch (DB-6).
- `PrinterGateway` + `DummyPrinterAdapter` over HTTP (SC-1); errors are mapped to `PRINTER_UNAVAILABLE`.
- Retry after a printer failure. The batch stays complete (D-13).
- Reprint (Could).

### Out of Scope
- Deciding that a batch is complete (004).
- Ticket preview rendering in the browser (006).

---

## Assigned Requirements

| FR | Requirement | Priority |
|----|-------------|----------|
| FR-18 | Ticket generation | Must (1–4), Could (5: reprint) |

Also delivers **DB-5** and the printer part of **DB-6**.

---

## Domain Concepts

### Key Entities
| Entity | Description | Attributes |
|--------|-------------|------------|
| Ticket | Composed ticket | ticketId, sessionId, batchId, header, lines[], totals, barcode (Code 128 of batchId), createdAt |
| PrintJob (dummy) | Received print | ticketId, content, receivedAt |

### Key Operations
| Operation | Description | Inputs | Outputs |
|-----------|-------------|--------|---------|
| composeTicket | Build from records | sessionId | Ticket |
| printTicket | Send via gateway | ticket | 201 + preview; 503 |
| getPrinterStatus | Strip | — | online/offline |

---

## Story Summary

| Metric | Count |
|--------|-------|
| Total Stories | 3 |
| Must Have | 2 |
| Should Have | 0 |
| Could Have | 1 |

### Stories

| Story ID | Goal | Priority | Status |
|----------|------|----------|--------|
| 001-compose-ticket-from-records | a weighing ticket built from the stored records of the completed batch, with a scannable barcode | Must | Planned |
| 002-print-ticket-via-printer | to print the ticket (F1) and, if the printer is down, retry later without affecting the completed batch | Must | Planned |
| 003-reprint-ticket | to reprint a ticket that is clearly marked as a reprint | Could | Planned |

---

## Dependencies

### Depends On
| Unit | Reason |
|------|--------|
| 004-weighing-session | Completed session + immutable records |

### Depended By
| Unit | Reason |
|------|--------|
| 006-weighing-station-ui | Print ticket (F1) and preview on the done view |

### External Dependencies
| System | Purpose | Risk |
|--------|---------|------|
| Real ticket printer | Future adapter target | Low–Medium: model and protocol unknown (A-04) |

---

## Technical Context

### Suggested Technology
NestJS modules `tickets` (composition) and `dummy-printer`; a Code 128 encoder library (chosen in Construction).

### Integration Points
| Integration | Type | Protocol |
|-------------|------|----------|
| WeighingMS → Dummy Printer | API | REST/JSON over loopback HTTP (SC-1) |

### Data Storage
| Data | Type | Volume | Retention |
|------|------|--------|-----------|
| Printed tickets (dummy) | PostgreSQL or in-memory, chosen in Construction | Few | Until reset |

---

## Constraints

- A printer failure never changes batch completion or the records.
- Ticket content comes only from the records and configuration, never from UI state.

---

## Success Criteria

### Functional
- [ ] `POST /api/tickets` for B-24187 → `201`, with a barcode that decodes to `B-24187`.
- [ ] Printer fault → `PRINTER_UNAVAILABLE`, Retry succeeds after restore.

### Quality
- [ ] Unit + Supertest; ≥ 80%.

---

## Bolt Suggestions

| Bolt | Type | Stories | Objective |
|------|------|---------|-----------|
| bolt-tickets-1 | Simple | compose + dummy printer + retry | Ticket composition, Code 128, Dummy Printer, gateway |
