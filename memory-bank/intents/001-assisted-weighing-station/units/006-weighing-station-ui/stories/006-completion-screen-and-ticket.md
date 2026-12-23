---
id: 006-completion-screen-and-ticket
unit: 006-weighing-station-ui
intent: 001-assisted-weighing-station
status: complete
priority: must
created: '2026-11-04T12:21:39Z'
assigned_bolt: 016-weighing-station-ui
implemented: true
---

# Story: 006-completion-screen-and-ticket

## User Story

**As an** operator
**I want** a "Confirm & print" screen that summarises the finished batch, shows whether it reached OrgaTEX, previews the ticket and lets me print and move to the next batch
**So that** I can close the batch with confidence

## Requirements

FR-16, FR-17, FR-18 (UI) · FR-20 AC3, AC5 · NFR-11 · ui-analysis V3 (prototype L567–616)

## Acceptance Criteria

- [ ] **Given** the 5th confirm, **When** done, **Then** V3 opens automatically with "Batch B-24187 weighed", Components weighed 5 of 5, All within tolerance YES/NO, Total dispensed 35.322 kg, Elapsed, Operator, matching the prototype layout, with all values from the API (the prototype's were static: DV)
- [ ] **Given** the write-back confirmed, **When** shown, **Then** "Written to OrgaTEX · CONFIRMED hh:mm:ss" with the server time
- [ ] **Given** the write-back pending, **When** shown, **Then** "Written to OrgaTEX: PENDING" with a Retry key; Retry calls 004/011 and updates to CONFIRMED
- [ ] **Given** the ticket preview, **When** shown, **Then** it renders the composed ticket (005/001) with a scannable barcode of B-24187
- [ ] **Given** Print ticket (F1), **When** pressed, **Then** the ticket is printed (201); if the printer is unavailable, "Printer unavailable" + Retry, and the batch stays complete
- [ ] **Given** Next batch (F3), **When** pressed, **Then** V1 shows B-24187 as WEIGHED (the prototype had no handler: DV)

## UI/UX Impact

The full V3 view.

## API Dependencies

Completion summary (004/010), write-back status and retry (004/011), ticket compose and print (005/001, 005/002).

## Test Expectations

- RTL: CONFIRMED / PENDING states; printer error; F1/F3.

## Technical Notes

- Barcode rendered from the server-provided ticket content (SVG), not regenerated in the client.

## Dependencies

### Requires
- 006/004, 004/010, 004/011, 005/001, 005/002

### Enables
- 006/008

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Next batch while PENDING | Allowed; the batch remains PENDING and is retryable when reopened |

## Out of Scope

- Reprint label (005/003 Could)
