---
id: 001-start-or-resume-session
unit: 004-weighing-session
intent: 001-assisted-weighing-station
status: complete
priority: must
created: '2026-11-04T12:21:39Z'
assigned_bolt: 007-weighing-session
implemented: true
---

# Story: 001-start-or-resume-session

## User Story

**As an** operator
**I want** to identify myself and start weighing a selected batch, or pick up where I left off after a quit or a restart
**So that** every weighing is attributed to me and no confirmed work is ever lost

## Requirements

FR-19 AC1 · FR-2 AC6 · FR-15 AC1 · D-03, D-07, D-12 · NFR-3, NFR-4

## Acceptance Criteria

- [ ] **Given** seeded operators, **When** the station starts, **Then** an operator is chosen from the list (default "R. Karim · Shift A") and stays for the session
- [ ] **Given** B-24187 selected (003/002), **When** a session starts, **Then** a WeighingSession (UUID) is created with operator, startedAt, and Blue RSPL (seq 1) ACTIVE, others PENDING
- [ ] **Given** a session with 2 confirmed components that was quit, **When** B-24187 is selected again, **Then** the same session resumes at seq 3 with seq 1–2 retained
- [ ] **Given** the server is restarted mid-batch, **When** the batch is reselected, **Then** the session resumes from the database (NFR-4)
- [ ] **Given** a COMPLETE session, **When** start is requested, **Then** `409` (batch already weighed)

## UI/UX Impact

Operator picker at start-up; top bar "Operator R. Karim · Shift A"; V2 opens on the active component.

## API Dependencies

Provides the session start/resume and session view endpoints; reads 003's station recipe; operator list.

## Test Expectations

- Domain unit tests: aggregate creation and resume position (100% branches).
- Supertest: start, resume after quit, resume after an app restart (test DB).

## Technical Notes

- Training-grade auth only: an operator picker, no password (tech-stack).
- Session state is persisted on every transition.

## Dependencies

### Requires
- 003/002, 003/003

### Enables
- 004/002–004/013, 006/003

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Different operator resumes | Allowed; later records carry the new operator; an OPERATOR_CHANGE audit event |

## Out of Scope

- Real authentication (deferred)
