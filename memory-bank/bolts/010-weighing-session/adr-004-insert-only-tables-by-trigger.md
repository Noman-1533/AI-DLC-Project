---
bolt: 010-weighing-session
created: 2026-11-11T13:22:00Z
status: accepted
superseded_by:
---

# ADR-004: Weighing records and audit events are insert-only, enforced by a database trigger written in raw SQL

## Context

A confirmed weighing must never change (FR-13 AC5, NFR-7, BRD DR-02). Data-stack rule 2 says "weighing records, overrides and audit events are insert-only; corrections are new records referencing the original". Story 006 asks for more than a missing endpoint: "no endpoint exists, **and the DB rejects it**".

Until now insert-only has been a **convention**: `audit_event` (bolt 007) is protected only because its repository has no update or delete method. Nothing stops other code from changing a row: a later repository, a script, a `deleteMany` in a test helper, or a cascade from a deleted session.

Prisma's schema language cannot declare "this table accepts inserts only". PostgreSQL can, with a row trigger. ADR-002 already set the pattern for a rule Prisma cannot express: raw SQL in the migration, a comment on the model, and a test.

## Decision

1. The bolt 010 migration adds, as raw SQL below Prisma's generated statements:
   - one function, `weighingms.refuse_change()`, which raises `insert-only table: <table>` (SQLSTATE `P0001`) for any UPDATE or DELETE;
   - a `BEFORE UPDATE OR DELETE … FOR EACH ROW` trigger calling it, on **`weighingms.weighing_record`** and on **`weighingms.audit_event`**.
2. `schema.prisma` carries a comment on both models naming the trigger and this ADR.
3. The application never updates or deletes these rows. The repositories offer insert (through the session save) and read only, so the trigger is a guard that the application never triggers.
4. **Test clean-up** between API tests uses `TRUNCATE … CASCADE` on the WeighingMS session tables. TRUNCATE does not fire row triggers, so tests can start clean. Row-by-row `deleteMany` clean-up is no longer possible.
5. **`npm run db:reset`** drops and recreates the schema, so it is unaffected.
6. **Tests prove it** at database level:
   - an UPDATE and a DELETE on each table are refused with the trigger's message;
   - deleting a session that has records or events is refused, because the cascade fires the trigger;
   - an INSERT still works.
7. Tables bolt 012 adds (e.g. an override event) follow this rule by attaching the same function.

## Rationale

The database is the last line of defence and the only one every path has to go through: application code, scripts and cascades alike. One small function plus two triggers turn data-stack rule 2 from a promise into a guarantee, and they meet story 006's "the DB rejects it" literally. The cost is small and visible: one raw-SQL block, and a TRUNCATE in the test helper.

### Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|--------------|
| Repository convention only (no update/delete methods) | Pure Prisma; what bolt 007 did | Nothing stops other code, a script, a test helper or a cascade from changing rows; does not meet "the DB rejects it" | Not a guarantee |
| Separate DB role without UPDATE/DELETE privileges (`REVOKE`) | Standard PostgreSQL; no trigger code | Needs two roles (migrations vs app) and two connection strings, in a training setup that has one local user; the migration role could still change rows | Too much setup for the training stack; easy to bypass with the owner role |
| `CREATE RULE … DO INSTEAD NOTHING` | Also raw SQL | Silently ignores the change instead of failing: a bug would go unnoticed | Silent failure is worse than an error |
| Row trigger that raises (chosen) | Loud failure, covers every path including cascades, one function reused by every insert-only table | Raw SQL outside `schema.prisma`; test clean-up must use TRUNCATE | - |

## Consequences

### Positive

- Records and audit events cannot be changed or deleted through the application database user, whoever runs the statement.
- An accidental cascade or a careless `deleteMany` fails loudly instead of destroying history.
- One pattern for every future insert-only table (overrides in bolt 012, write-back attempts in bolt 014).

### Negative

- `schema.prisma` no longer describes the whole database (the same trade-off as ADR-002). The trigger is documented by comment and here.
- Test helpers must use `TRUNCATE`. A helper written with `deleteMany` fails with the trigger's message.
- Mutable state stays mutable: `session_component` (state, verification, `actual_mg`) is not protected. The record is the immutable proof, and the component row is the working state.

### Risks

- **The trigger could be lost** if migrations are squashed or regenerated from the schema. Mitigation: the database-level tests above fail at once if it is missing.
- **A superuser can still disable triggers.** Acceptable in the training build; a production deployment would add the privilege split (rejected alternative 2) on top.

## Related

- **Stories**: 004/006 (confirm: "the DB rejects it"), 004/004 (RETARE event), 004/005 (scan events), 004/007 (ABANDON event); later 004/009 (override events), 004/012 (history and audit)
- **Requirements**: FR-13 AC5, FR-19 AC4, NFR-7; BRD DR-02
- **Standards**: data-stack rule 2 (insert-only). Add to the data-stack Data Rules: "insert-only tables carry the `refuse_change` trigger (ADR-004); test clean-up uses TRUNCATE"
- **Previous ADRs**: ADR-002 (raw SQL in a migration for a rule Prisma cannot express), ADR-003 (the record's snapshots come from the session copy)
