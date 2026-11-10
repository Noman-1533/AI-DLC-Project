---
bolt: 007-weighing-session
created: 2026-11-10T11:48:00Z
status: accepted
superseded_by:
---

# ADR-002: One open session per batch, enforced by a partial unique index written in raw SQL

## Context

The WeighingSession aggregate's first invariant is "at most one non-COMPLETE session per batch". Bolt 006 showed that two selections of the same batch arriving at the same moment both read RELEASED, and both succeed. If each also created a session, one batch would be weighed in two sessions, and records would be split between them.

A check in application code (find, then insert) has the same race. COMPLETE sessions must remain, so a plain unique key on `batch_id` would block a batch that is weighed, completed and later handled again. The rule therefore needs a **partial** unique index: `UNIQUE (batch_id) WHERE status = 'ACTIVE'`.

Prisma's schema language cannot declare a partial index. Until now, every table and index has been described in `schema.prisma`.

## Decision

1. The migration that creates `weighingms.weighing_session` adds, as raw SQL below Prisma's generated statements:
   `CREATE UNIQUE INDEX weighing_session_one_active_per_batch ON weighingms.weighing_session (batch_id) WHERE status = 'ACTIVE';`
2. `schema.prisma` carries a comment on the model naming the index and this ADR, so a reader of the schema knows it exists.
3. The session repository's `create` turns a unique-violation on that index into a "session already open" result. The start use case then loads the open session and returns it as a **resume**: no error, no second session.
4. A test proves it at database level (two inserts → one row, second refused) and at API level (two simultaneous `POST /api/station/sessions` → one session, both `2xx`, the same `sessionId`).

## Rationale

The database is the only place that can make the invariant hold under concurrency without a lock or a queue. A partial index keeps COMPLETE history unrestricted, and PostgreSQL supports it natively (data-stack: PostgreSQL chosen for real transactional guarantees).

### Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|--------------|
| Application check only (find open, then insert) | Pure Prisma, no raw SQL | Race between find and insert - exactly the bolt 006 double-tap case | Does not protect the invariant |
| `SELECT … FOR UPDATE` / advisory lock around start | Works without a partial index | Lock handling in every start; nothing to lock on when no row exists yet (needs an advisory lock keyed on the batch id) | More moving parts than one index |
| Separate `open_session` table with `batch_id` as primary key, row deleted at completion | Expressible in Prisma | A second table to keep in sync; a delete on completion conflicts with the insert-only spirit of NFR-7 | Extra state for a rule the database can state directly |
| Partial unique index in raw SQL (chosen) | Exact rule, enforced under any concurrency, keeps history | One index lives outside `schema.prisma` | - |

## Consequences

### Positive

- The double-tap / two-tablet case cannot create two sessions, whatever the timing.
- Completed sessions are never restricted.

### Negative

- `schema.prisma` is no longer the complete description of the database; the index is documented by comment and here.
- `prisma migrate dev` may report drift on a hand-edited migration if someone regenerates it; the index must be kept when a migration is squashed or recreated.

### Risks

- The index could be lost if migrations are ever reset and regenerated from the schema. Mitigation: an integration test inserts two ACTIVE sessions for one batch and expects the second to fail. It fails at once if the index is missing.

## Related

- **Stories**: 004/001 (start or resume session), 003/002 edge case "two quick selections"
- **Requirements**: D-03, NFR-4
- **Standards**: add to `data-stack.md` Data Rules: "constraints Prisma cannot express are added as raw SQL in the migration, commented on the model and covered by a test (ADR-002)"
- **Previous ADRs**: none
