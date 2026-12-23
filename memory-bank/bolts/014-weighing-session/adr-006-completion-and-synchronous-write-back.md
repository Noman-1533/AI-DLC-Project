---
bolt: 014-weighing-session
created: 2026-12-22T18:10:56Z
status: accepted
superseded_by:
---

# ADR-006: The batch completes with its last confirmation; the first write-back runs right after the commit, with manual Retry and no background job

## Context

When the last component of a batch is confirmed, three things must happen:
- the session becomes COMPLETE (FR-16);
- a stable Idempotency-Key exists before the first attempt (story 011 technical note);
- the actual consumption is posted to OrgaTEX **exactly once** (FR-17, NFR-5, IR-08).

D-13 says: if OrgaTEX is down at write-back, the batch stays **complete locally**, the UI shows "Written to OrgaTEX: PENDING" with a Retry, and a successful retry posts exactly once. Story 011 also says there is **no automatic background retry in this release**.

Two questions follow. **When** is the session complete: in the last confirmation, or in a separate step? **When and where** is OrgaTEX called: in the same request, or by a background job?

## Decision

1. **Completion is part of the last confirmation's transaction.** Confirming or overriding the last component commits, in **one transaction**:
   - its record and CONFIRMED;
   - the session's COMPLETE status and `completedAt`;
   - a new write-back in state **PENDING** with a new **Idempotency-Key** (UUID, unique);
   - the SESSION_COMPLETED event.

   The explicit `POST …/complete` remains: it gives `409 BATCH_INCOMPLETE` when not ready, is idempotent when already complete, and completes sessions confirmed before this bolt.
2. **The first write-back attempt runs synchronously, right after the commit, in the same request.** It comes after the tare on activation, if there is one. The `201` of that confirm or override carries the outcome (`completion.writeBack`).
3. **Every attempt sends the same key and the same body.** The body is built only from the immutable records, so OrgaTEX replays the original receipt and never stores a second posting.
4. **A failed attempt is a state, not an HTTP error:**
   - the write-back stays PENDING with `lastErrorCode`;
   - a WRITE_BACK audit event records the attempt;
   - the failure is logged with diagnostic detail (IR-09).
5. **Retry is manual** (`POST …/write-back`). There is **no background job, scheduler or automatic retry**. A Retry on a CONFIRMED write-back makes no call.
6. **No gateway call is ever made inside a database transaction.** The attempt's result is saved in its own short transaction, conditional on the write-back still being PENDING at the same attempt count.

## Rationale

- **Atomic completion** makes "complete locally" (D-13) literal: a crash or a restart can never leave a batch "all confirmed but not complete", or complete without a key. Completion and the key are durable before OrgaTEX is called. The model's invariants 14-15 hold by construction.
- **The synchronous first attempt** keeps the training build simple and deterministic: one request, one visible outcome, no hidden worker to start, stop, monitor or test.
  - The cost is bounded: `ORGATEX_TIMEOUT_MS` (2 s) at most, on one confirmation per batch.
  - Story 011's "no automatic background retry" means a worker would only ever make the *first* attempt, so it would add moving parts for no benefit.
- **The same key plus the same body** turns every retry, ambiguous timeouts included, into a safe replay. That is how NFR-5 holds without distributed locking.

### Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|--------------|
| Complete in a separate step after the last confirmation (UI calls `complete`) | Smaller confirm transaction | A crash between the two leaves "all confirmed, not complete"; two round trips; the key could be missing | Weakens D-13's "complete locally" |
| Background worker / outbox that posts and retries automatically | Confirm answers immediately; automatic recovery | Contradicts the story ("no automatic background retry in this release"); a worker to run and test; the UI must poll for the outcome | Out of scope for this release; can be added later on top of this design |
| Call OrgaTEX inside the completing transaction | One step | Holds locks during a network call; a timeout would roll back the completion | Breaks D-13 and bolt 010's rule (no device call inside a transaction) |
| Treat a failed write-back as an HTTP error (`503`) | Familiar | The batch *is* complete; an error code would suggest it isn't | A state, as ADR-001 decided for an offline scale |

## Consequences

### Positive

- One durable fact (COMPLETE plus the key) before any integration call; restarts can't lose or duplicate it.
- The done view gets everything it needs from the last confirm's answer (summary plus write-back state).
- Exactly-once posting comes from a stable key and a deterministic body, verified against the real dummy.

### Negative

- The last confirmation's answer can take up to `ORGATEX_TIMEOUT_MS` longer while OrgaTEX is slow or down.
- A PENDING write-back stays PENDING until someone presses Retry. Nothing recovers it automatically.

### Risks

- **An operator never presses Retry:** the batch stays WEIGHING in OrgaTEX. Mitigation:
  - the done view shows PENDING with Retry (bolt 016);
  - the session and its WRITE_BACK events make PENDING batches findable;
  - an automatic retry can be added later as a new decision, reusing the same key and body.
- **OrgaTEX refuses for a business reason** (e.g. `409 BATCH_ALREADY_WEIGHED` with another key): Retry won't help. The code is kept on the write-back and in the event for a supervisor to investigate.

## Related

- **Stories:** 004/010 (complete batch), 004/011 (write-back with Retry), 004/012 (WRITE_BACK in the audit trail); UI 006/006 (done view, bolt 016)
- **Requirements:** FR-16, FR-17, FR-20 AC5; D-13; NFR-3, NFR-5; IR-05, IR-08, IR-09; Workbook Step 26
- **Previous ADRs:** ADR-001 (an unavailable device is a state, not an error), ADR-003 (records snapshot the recipe), ADR-004 (records and events are insert-only)
- **Bolt 002:** the Dummy OrgaTEX consumption contract (unique batch + key, stored receipt, replay)
