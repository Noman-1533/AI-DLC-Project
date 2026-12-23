---
id: 001-compose-ticket-from-records
unit: 005-ticket-printing
intent: 001-assisted-weighing-station
status: complete
priority: must
created: '2026-11-04T12:21:39Z'
assigned_bolt: 015-ticket-printing
implemented: true
---

# Story: 001-compose-ticket-from-records

## User Story

**As an** operator
**I want** a weighing ticket built from the stored records of the completed batch, with a scannable barcode
**So that** the weighed containers travel to the machine with an accurate, identifiable label

## Requirements

FR-18 AC2–AC4 · T-06 · NFR-15 · IR-16 · A-04

## Acceptance Criteria

- [ ] **Given** B-24187 complete, **When** the ticket is composed, **Then** it contains the header "FCI DYEING — WEIGHING TICKET" (configurable), Batch B-24187, Order SO-9931, Machine JET-04, Shade Teal 4C, Date (yyyy-mm-dd hh:mm), Operator R. Karim, one line per component with short name, target and actual in its unit (e.g. "Yellow RGB 94.0 94.2 g"), and "ALL WITHIN TOLERANCE" (or an override notice listing the OVERRIDDEN components)
- [ ] **Given** the ticket, **When** its barcode is decoded, **Then** it is a real Code 128 that reads "B-24187", with the batch id text below
- [ ] **Given** the ticket, **When** composed, **Then** every value comes from the WeighingRecords and configuration, never from client-supplied values
- [ ] **Given** an incomplete batch, **When** composition is requested, **Then** `409 BATCH_INCOMPLETE`

## UI/UX Impact

The V3 ticket preview content (006/006), reproducing the prototype ticket (L567–616); the prototype's decorative barcode is replaced by a real one (DV).

## API Dependencies

Reads 004's completed session and records.

## Test Expectations

- Unit tests: field mapping, unit formatting, override notice.
- A barcode decode test (library round-trip).

## Technical Notes

- Code 128 library chosen in Construction (an ADR if relevant). Short names come from the configuration or a naming rule (e.g. "Remazol Yellow RGB" → "Yellow RGB").

## Dependencies

### Requires
- 004/010

### Enables
- 005/002, 006/006

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Long component name | Truncated to the ticket width with no wrap overflow |

## Out of Scope

- Physical printer layout and commands (A-04)
