---
id: 009-supervisor-override
unit: 004-weighing-session
intent: 001-assisted-weighing-station
status: complete
priority: must
created: '2026-11-04T12:21:39Z'
assigned_bolt: 012-weighing-session
implemented: true
---

# Story: 009-supervisor-override

## User Story

**As a** supervisor
**I want** to authorise confirming an out-of-tolerance weight with my PIN and a reason
**So that** a justified exception can proceed while staying fully accountable

## Requirements

FR-21 · D-08 · NFR-12, NFR-13 · BR-07, BR-13 · A-08 · T-03

## Acceptance Criteria

- [ ] **Given** the weight within tolerance, **When** an override is requested, **Then** `409 OVERRIDE_NOT_APPLICABLE` (not offered)
- [ ] **Given** an out-of-tolerance weight, **When** a wrong PIN is supplied, **Then** `403 INVALID_SUPERVISOR_PIN`; no record; an OVERRIDE_REFUSED audit event without the PIN
- [ ] **Given** an out-of-tolerance weight, **When** the reason is empty, **Then** `400 VALIDATION_FAILED`
- [ ] **Given** the correct PIN and a reason, **When** submitted, **Then** the record is inserted with result OVERRIDDEN, supervisorId, reason, time; an OVERRIDE audit event; progression continues
- [ ] **Given** any log line or API response, **When** inspected, **Then** the PIN never appears (NFR-13); PINs are stored hashed
- [ ] **Given** an override pending, **When** the session view is read, **Then** status "OVERRIDE REQUESTED — AWAITING SUPERVISOR"

## UI/UX Impact

The "Supervisor override" control on V2 (only when out of tolerance); a PIN + reason dialog (006/005).

## API Dependencies

Provides the session override action.

## Test Expectations

- Domain tests: applicability, PIN check (hash), reason rule.
- Supertest: 403 / 400 / 200; a log-capture test asserting the PIN is absent.

## Technical Notes

- Seeded training supervisor with a training PIN (D-12), hashed in the seed. Repeated wrong PINs: lockout is out of scope (training grade).

## Dependencies

### Requires
- 004/006, 004/008

### Enables
- 004/010 (All within tolerance = NO), 006/005

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Weight changes back into band during PIN entry | The override still applies only if out of tolerance at submit; otherwise `409` and a normal confirm is offered |

## Out of Scope

- Remote supervisor approval (deferred)
