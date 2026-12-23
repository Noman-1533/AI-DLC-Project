---
last_updated: 2026-12-22T18:10:56Z
total_decisions: 6
---

# Decision Index

This index tracks all Architecture Decision Records (ADRs) created during Construction bolts.
Use this to find relevant prior decisions when working on related features.

## How to Use

**For Agents**: Scan the "Read when" fields below to identify decisions relevant to your current task. Before implementing new features, check if existing ADRs constrain or guide your approach. Load the full ADR for matching entries.

**For Humans**: Browse decisions chronologically or search for keywords. Each entry links to the full ADR with complete context, alternatives considered, and consequences.

---

## Decisions

<!-- Entries are appended below in reverse chronological order (newest first) -->
<!-- Format for each entry:

### ADR-{n}: {title}
- **Status**: {proposed|accepted|deprecated|superseded}
- **Date**: {YYYY-MM-DD}
- **Bolt**: {bolt-id} ({unit-name})
- **Path**: `bolts/{bolt-id}/adr-{n}-{slug}.md`
- **Summary**: {First sentence from Context}. {First sentence from Decision}.
- **Read when**: {Agent guidance - domain keywords and scenarios when this ADR is relevant}

-->

### ADR-006: The batch completes with its last confirmation; the first write-back runs right after the commit, with manual Retry and no background job
- **Status**: accepted
- **Date**: 2026-12-22
- **Bolt**: 014-weighing-session (004-weighing-session)
- **Path**: `bolts/014-weighing-session/adr-006-completion-and-synchronous-write-back.md`
- **Summary**: The last confirmation must complete the batch locally and durably before OrgaTEX is told, and the consumption must be posted exactly once (D-13, NFR-5). Completion, the write-back (PENDING) and its Idempotency-Key commit with the last record; the first attempt runs synchronously after the commit, a failure stays PENDING (not an HTTP error), and Retry is manual with the same key and body.
- **Read when**: Working on batch completion, OrgaTEX write-back, Retry, idempotency keys, the done view, background jobs or automatic retries, or anything that calls an external system after a commit

### ADR-005: Overshoot is blocked and recovered by the operator; no recipe recalculation (Workbook Step 24)
- **Status**: accepted
- **Date**: 2026-12-22
- **Bolt**: 012-weighing-session (004-weighing-session)
- **Path**: `bolts/012-weighing-session/adr-005-overshoot-block-and-recover.md`
- **Summary**: The prototype shows overshoot as a business question, and its proposed recalculation rests on the unconfirmed assumption A-08. An over-tolerance component stays unconfirmed until the operator removes material, re-tares, quits or gets a supervisor override (OVERRIDDEN); no target is ever recalculated, surplus is measured above the target, and an override is allowed on both sides of the band.
- **Read when**: Working on overshoot, surplus, the overshoot panel, supervisor override, recipe targets after start, write-back totals or tickets with overridden components, or a request to add surplus compensation

### ADR-004: Weighing records and audit events are insert-only, enforced by a database trigger written in raw SQL
- **Status**: accepted
- **Date**: 2026-11-11
- **Bolt**: 010-weighing-session (004-weighing-session)
- **Path**: `bolts/010-weighing-session/adr-004-insert-only-tables-by-trigger.md`
- **Summary**: A confirmed weighing must never change (FR-13 AC5, NFR-7, BRD DR-02). The migration adds a `refuse_change()` function and a `BEFORE UPDATE OR DELETE` row trigger on `weighing_record` and `audit_event`, and test clean-up uses `TRUNCATE`.
- **Read when**: Adding or changing an insert-only table (records, audit events, overrides, write-back attempts), writing test clean-up helpers, deleting sessions, or squashing or regenerating migrations

### ADR-003: Copy the station recipe into the session when it starts
- **Status**: accepted
- **Date**: 2026-11-10
- **Bolt**: 007-weighing-session (004-weighing-session)
- **Path**: `bolts/007-weighing-session/adr-003-recipe-snapshot-at-session-start.md`
- **Summary**: A session weighs the lines of one recipe, possibly over a long time: it can be quit, resumed by another operator, or resumed after a server restart (NFR-4). When a session is created, each station-recipe line (target, tolerance, lot, container, tare and the selected scale) is copied into `session_component` and the session reads only its own copy from then on.
- **Read when**: Working on session resume, weighing records and their snapshots, re-tare or confirmation, the ticket contents, or anything that asks whether a container-master or threshold change affects a running batch

### ADR-002: One open session per batch, enforced by a partial unique index written in raw SQL
- **Status**: accepted
- **Date**: 2026-11-10
- **Bolt**: 007-weighing-session (004-weighing-session)
- **Path**: `bolts/007-weighing-session/adr-002-one-open-session-per-batch.md`
- **Summary**: The WeighingSession aggregate's first invariant is "at most one non-COMPLETE session per batch". The migration adds `UNIQUE (batch_id) WHERE status = 'ACTIVE'` as raw SQL, and a racing second start becomes a resume.
- **Read when**: Changing the weighing_session table or its migrations, squashing or regenerating migrations, adding a constraint Prisma cannot express, or handling concurrent session starts

### ADR-001: The live view reports an unavailable scale as a state (200), not as an error (503)
- **Status**: accepted
- **Date**: 2026-11-10
- **Bolt**: 007-weighing-session (004-weighing-session)
- **Path**: `bolts/007-weighing-session/adr-001-live-view-offline-state.md`
- **Summary**: The Weigh screen polls `GET /api/station/sessions/{sessionId}/live` about ten times a second. While the selected scale is unavailable that endpoint answers `200` with `scale.online: false`, `canConfirm: false` and `blockedBy: SCALE_OFFLINE`; every other endpoint keeps `503`.
- **Read when**: Designing polled read endpoints, deciding between 503 and a state in the body, or building the Weigh screen's offline behaviour
