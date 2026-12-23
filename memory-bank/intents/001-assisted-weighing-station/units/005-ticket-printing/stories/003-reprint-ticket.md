---
id: 003-reprint-ticket
unit: 005-ticket-printing
intent: 001-assisted-weighing-station
status: complete
priority: could
created: '2026-11-04T12:21:39Z'
assigned_bolt: 015-ticket-printing
implemented: true
---

# Story: 003-reprint-ticket

## User Story

**As an** operator
**I want** to reprint a ticket that is clearly marked as a reprint
**So that** a lost or damaged ticket can be replaced without confusion about which one is the original

## Requirements

FR-18 AC5 (Could) · BRD FR-28

## Acceptance Criteria

- [ ] **Given** a ticket already printed for B-24187, **When** it is printed again, **Then** the new ticket carries "REPRINT" and the reprint time; a TICKET_REPRINT audit event
- [ ] **Given** a reprint, **When** composed, **Then** all other content equals the original (from the same records)

## UI/UX Impact

The Print ticket label changes to "Reprint ticket" after the first successful print (V3).

## API Dependencies

Extends the 005/002 print action.

## Test Expectations

- Unit test: the reprint flag; Supertest: the second print is marked.

## Technical Notes

- Could priority, so it is scheduled last in the bolt plan.

## Dependencies

### Requires
- 005/002

### Enables
- None

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| First print failed | The next successful print is not a reprint |

## Out of Scope

- Reprint from a history screen (deferred)
