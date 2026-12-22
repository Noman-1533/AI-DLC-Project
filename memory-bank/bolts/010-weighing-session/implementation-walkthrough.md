---
stage: implement
bolt: 010-weighing-session
created: 2026-11-11T14:52:00Z
---

## Implementation Walkthrough: weighing-session (bolt 010)

### Summary

The operator's four commands on the active component are in place, built from the approved domain model (decisions 1-9), technical design (decisions 1-9) and ADR-004:

- **re-tare** (story 004);
- **verify scan** (story 005);
- **confirm** (story 006);
- **quit** (story 007).

A confirmation creates an insert-only **WeighingRecord**, moves the sequence to the next component and tares its scale. The database now refuses any change to records and audit events (ADR-004).

- **Gate:** `npm run check` is green: format, lint, typecheck, **603 server tests** (519 before this bolt) and 173 client tests.
- **Coverage:** the weighing domain is at 100% statements, branches, functions and lines.
- **Smoke test:** confirming Blue RSPL on the dev server answered `201` with the full record.

### Structure Overview

The module keeps bolt 007's layering inside `server/src/modules/weighing/`:
- the domain gains a command policy, the record and the aggregate's commands;
- the application layer gains one service for the four commands, plus a small helper for the tare on activation;
- the repository gains one transactional `save`;
- the controller gains four routes.

The migration adds the new columns, the `weighing_record` table and the insert-only trigger.

### Completed Work

**Database**
- [x] `server/prisma/migrations/20261111143306_weighingms_records/migration.sql`:
  - `session_component` gains `colour`, `verification` (enum `component_verification`, default UNVERIFIED), `scanned_code`, `verified_at`, `actual_mg` and `confirmed_at`;
  - new table `weighing_record`, with UNIQUE (`session_id`, `seq`), a foreign key (`session_id`, `seq`) → `session_component` and an operator foreign key;
  - **ADR-004, written by hand:** the function `refuse_change()` and the triggers `weighing_record_insert_only` and `audit_event_insert_only`.
- [x] `server/prisma/schema.prisma`: the new columns, the `WeighingRecord` model and the `ComponentVerification` and `WeighingResult` enums. Both insert-only models carry a comment naming the trigger and ADR-004.

**Domain** (pure; no NestJS or Prisma imports)
- [x] `domain/component-command-policy.ts` (new):
  - `checkSequence`: SESSION_NOT_ACTIVE → COMPONENT_NOT_FOUND → ALREADY_CONFIRMED → OUT_OF_SEQUENCE;
  - `identityBlock`: the IdentityPolicy;
  - `scanOutcome`: VERIFIED / MISMATCH / NOT_A_DYESTUFF_CODE.
- [x] `domain/weighing-record.ts` (new): the record type and `buildRecord`, which snapshots identity, lot, container, tare, scale and limits from the session copy.
- [x] `domain/weighing-session.ts`:
  - components gain `colour`, `verification`, `actualMg` and `confirmedAt`;
  - six new event types;
  - `confirmComponent` (record, CONFIRMED, next ACTIVE, COMPONENT_CONFIRMED);
  - `withVerification`;
  - `abandonComponent` (stays ACTIVE, verification reset, ABANDON).
- [x] `domain/weight-evaluation.ts`: `blockedBy` gains IDENTITY_MISMATCH and IDENTITY_NOT_VERIFIED, in the approved order.

**Application**
- [x] `application/component-commands.service.ts` (new), with `retare`, `verify`, `confirm` and `quit`. Each one:
  - loads the session and runs the sequence checks;
  - calls the scale outside any transaction;
  - saves once;
  - tares after the commit (confirm only).

  Details:
  - **Confirm:** checks container and identity before reading the scale (model decision 5). A `422` writes CONFIRM_BLOCKED; a `503` writes nothing.
  - **Verify:** recognises a batch id from the session's own batch, then the station queue. If OrgaTEX is down, only the own batch id counts.
- [x] `application/activation-tare.ts` (new): the tare on activation. It never fails the command: it returns `TareOutcome` and logs a warning on failure.
- [x] `application/session.service.ts`: start and resume tare the active component's scale after the commit and return `tare`. The colour is copied into the session.
- [x] `application/live-evaluation.service.ts`:
  - passes the identity verdict to the evaluator;
  - returns `verification`;
  - answers `200` with `activeSeq: null` and nulls once every component is confirmed. A COMPLETE session is still `409`.
- [x] `application/session-view.ts`: each component gains `colour`, `actualMg` and `verification`.

**Infrastructure**
- [x] `infrastructure/session.repository.ts`: `save(session, components, events, at, record?)` runs one interactive transaction:
  - every changed component is updated **only if it is still in the state it was loaded in**; if 0 rows match, `ComponentChangedError` rolls everything back;
  - a duplicate record (`P2002`) maps to the same error;
  - the record and the events are inserted only.
- [x] `infrastructure/weighing-record.repository.ts` (new): read only (`findBySession`, `findBySessionAndSeq`).

**Presentation and configuration**
- [x] `weighing.controller.ts`: `POST /api/station/sessions/{sessionId}/components/{seq}/retare|verify|confirm|quit`.
  - Answers: `200`, `200`, `201`, `200`.
  - `sessionId` goes through `ParseUUIDPipe`. A `seq` that is not an integer ≥ 1 gets `400 VALIDATION_FAILED`.
  - `POST /sessions` now also returns `tare`.
- [x] `dto/weighing.dto.ts`:
  - `VerifyScanDto`: trimmed, non-empty, ≤ 64 printable characters;
  - result DTOs for the four commands;
  - extended session and live DTOs for Swagger.
- [x] `shared/errors/domain-error.ts`: COMPONENT_NOT_FOUND 404; ALREADY_CONFIRMED, OUT_OF_SEQUENCE, CONTAINER_MISSING and IDENTITY_NOT_VERIFIED 409; OUT_OF_TOLERANCE and OUT_OF_RANGE 422.
- [x] `shared/config/app-config.ts` and `.env.example`: `REQUIRE_DYESTUFF_SCAN`, default `false`. It is parsed strictly, so anything but true or false stops the boot.

**Tests** (84 new)
- [x] `domain/component-command-policy.spec.ts`: every sequence refusal, the 6 combinations of identity state and policy setting, and the scan outcomes (trim, exact case, batch id).
- [x] `domain/weighing-session.spec.ts`:
  - the Step 25 record snapshot (Yellow RGB, 94.2 g → limits 93.5 / 94.5 g, tare 214.0 g, C-12, lot 2026-0387);
  - progression and the last confirm (`next` null);
  - the refusals, the last scan winning, and quit.
- [x] `domain/weight-evaluation.spec.ts`: identity in `canConfirm`, and the full `blockedBy` order.
- [x] `application/component-commands.service.spec.ts` (mocked ports):
  - container missing;
  - required scan, even with the scale offline;
  - unexpected scale errors and a scale missing from the catalog;
  - one save, then the next tare;
  - a failed post-commit tare;
  - the last component;
  - a concurrent change mapped to `409`;
  - OrgaTEX down during a verify.
- [x] `test/weighing-commands.api.spec.ts` (Supertest, real database, dummies driven through `/api/_sim`):
  - **Step 23:** all five components confirmed in order, ending with `activeSeq: null`;
  - **Step 25:** the full record, the database row and the event;
  - the **Step 22 values** through the API: 93.5 / 94.0 / 94.5 g → `201`; 93.4 / 94.6 g → `422`, with no record;
  - OUT_OF_RANGE;
  - a double tap, and two confirms at once (exactly one `201`);
  - `503` writes nothing; a failed next tare still returns `201`;
  - re-tare in overshoot, and after confirm;
  - mismatch → `409`, then the right scan → `201`;
  - a batch id;
  - quit, then resume at the same component and tared; quit with the scale offline;
  - `404`s, `400`s, and a body sent to confirm being ignored (T-05).
- [x] `test/insert-only.db.spec.ts` (ADR-004):
  - an UPDATE or DELETE on either table is refused with the trigger's message;
  - Prisma `updateMany` and `deleteMany` are refused too;
  - deleting a session with events is refused through the cascade;
  - an INSERT still works.
- [x] Updated: the bolt 007 specs (new component fields); `test-db.ts` clean-up now uses `TRUNCATE`; the live spec now expects `activeSeq: null` instead of `409` once every component is confirmed.

### Key Decisions

- **One `save` with conditional updates** instead of separate methods per command. The repository compares each component with its loaded state and updates only what changed, with the loaded state in the WHERE clause. This gives every command (confirm, verify, quit) the same protection against concurrent changes.
- **Refusals in the policy are values, not exceptions.** The domain stays free of HTTP codes; the service maps them to `DomainError`.
- **The session view is returned with every command** (`isResume: false`), so the UI needs no second call.

### Deviations from Plan

1. **No separate `identity.config.ts`:** `REQUIRE_DYESTUFF_SCAN` is part of `AppConfig` and its boot validation, like every other variable, so it is still parsed strictly at boot. The design's layer diagram named a separate file.
2. **`ActivationTare` is a small separate provider:** the design put the tare inside the session and commands services. Both services need the same "tare and never fail" behaviour, so it is shared.
3. **OUT_OF_RANGE is tested with an over-capacity load, not a negative reading.** The simulator's `set-weight` accepts only weights ≥ 0. Negative readings are covered by the domain tests (bolt 007).
4. **The insert-only enums use database names** `component_verification` and `weighing_result`, as in the design. Bolt 007's enums kept Prisma's default names.

### Finding for Review

**The automatic tare after a confirm runs while the confirmed material is still on the scale.** It runs right after the commit (model decision 1), before the operator has removed the full container and put the next empty one on. So when the next component is weighed on the **same** scale:

- the scale is tared with the previous component's load on it. When that load is taken off, the reading goes negative, and the operator must re-tare (F2) with the new empty container;
- on the 32 kg scale, Sodium Sulphate (24 kg) and Soda Ash (9.6 kg) together exceed the capacity. Without that re-tare, Soda Ash reads OUT_OF_RANGE.

The Step 23 API test therefore does what an operator would: remove the confirmed material, wait for the reading to settle, then re-tare. The prototype gives no rule here, and the stories say "tared with the empty container". I have **not** changed the approved behaviour. Options for bolt 011 or a later decision:
- (a) keep it, and let the Weigh screen prompt "Place the next container and press F2";
- (b) tare the next component only when its scale differs from the one just used;
- (c) do not tare automatically after a confirm, only on start and resume.

### Dependencies Added

None.

### Developer Notes

- **Migration:** `npm run db:migrate` (or `db:reset`) applies `20261111143306_weighingms_records`. The dev database has it already.
- **Sessions started before this bolt** have `colour: null`, and every component is UNVERIFIED.
- **The dev database has a smoke test in it:** B-24187 has Blue RSPL confirmed and Red RB active. `npm run db:reset` clears it.
- **Insert-only rows:** clean-up of records and audit events must use `TRUNCATE`; `resetWeighingSessions` does. A `deleteMany` on either table now fails with `insert-only table: …`.
- **Client:** it does not handle `activeSeq: null` in the live view yet. The Weigh screen reaches that state only through confirm, which arrives in bolt 011.
- **Planned for the Test stage:**
  - the NFR-3 durability test (child process killed after the `201`);
  - `evidence/STEP-25-transaction.json`;
  - the Step 23 server run log;
  - a coverage run.
