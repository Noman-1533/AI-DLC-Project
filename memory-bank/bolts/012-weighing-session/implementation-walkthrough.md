---
stage: implement
bolt: 012-weighing-session
created: 2026-12-22T16:56:00Z
---

## Implementation Walkthrough: weighing-session (bolt 012)

### Summary

Overshoot detection and the supervisor override are in place, built from:
- the approved domain model;
- the technical design (decisions 1-9);
- **ADR-005**, the Workbook Step 24 rule: block and recover, no recalculation, surplus above target, override on both sides of the band.

What now works:
- **While over tolerance,** the live evaluation reports the surplus (mg and tenths of a percent), the recovery actions and whether an override is available.
- **Each overshoot episode is logged once.**
- **The operator can raise and cancel an override request.**
- **A supervisor's PIN and reason confirm an out-of-tolerance weight as OVERRIDDEN.** The PIN is stored only as a scrypt hash, and it never appears in a log line, answer or audit event; a log-capture test proves it.

Results:
- **`npm run check` is green:** 673 server tests (57 new) and 208 client tests.
- **The weighing domain is at 100 %** statements, branches, functions and lines.

### Structure Overview

- **Database:** a supervisor table, episode and request columns on the component, and the override fields on the record, guarded by a raw-SQL CHECK.
- **Domain:** a surplus policy (the one place for U-08), an override policy, and the extended evaluation, record and aggregate.
- **Application:** three new commands, the live view's episode transitions, the supervisor list, and the PIN hasher behind a port.

### Completed Work

**Database and seed**
- [x] Migration `20261222163459_weighingms_override`:
  - table `supervisor` (id, name, `pin_hash`, `is_default`);
  - `session_component` gains `overshoot_started_at`, `override_requested_at` and `override_requested_by`;
  - `weighing_record` gains `supervisor_id` (FK) and `override_reason`;
  - enum `weighing_result` gains OVERRIDDEN;
  - **raw-SQL CHECK** `weighing_record_override_fields`: OVERRIDDEN ⇔ supervisor and reason are present. It uses `result::text` because the new enum value can't be used in the same transaction.
- [x] Migration `20261222163535_weighingms_override_supervisor_restrict`: the supervisor FK becomes `ON DELETE RESTRICT` (Deviation 2).
- [x] `schema.prisma`: the `Supervisor` model, the new fields, and comments naming the CHECK.
- [x] `prisma/seed/training-scenario.json`: `weighingms.supervisors` holds `SUP-01` "Training Supervisor", default, with **only the scrypt hash** of the training PIN. Scenario validation refuses anything that is not a scrypt hash ("never a PIN").
- [x] `infrastructure/supervisor-master.loader.ts`, called from `prisma/seed.ts`. It is idempotent, like the operators' loader.
- [x] `README.md`: a new "Training accounts" section (operator, supervisor, training PIN, how to change it).

**Domain** (pure)
- [x] `domain/surplus-policy.ts` (new):
  - `surplusMg`: weighed − target above the upper limit (U-08 = target);
  - `surplusPctTenths`: integer, half up (96.4 g → 26).
- [x] `domain/override-policy.ts` (new):
  - `overrideAvailable`: over or under tolerance only;
  - `recoveryActions`: while OVER: REMOVE_MATERIAL, RETARE, QUIT, plus SUPERVISOR_OVERRIDE when available;
  - `overrideDecision`: APPLICABLE / OUT_OF_RANGE / NOT_APPLICABLE.
- [x] `domain/weight-evaluation.ts`: gains `surplusPctTenths`, `recoveryActions` and `overrideAvailable`; `canConfirm` and `blockedBy` are unchanged.
- [x] `domain/weighing-record.ts`: `result` can be OVERRIDDEN; `supervisorId` and `overrideReason`.
- [x] `domain/weighing-session.ts`:
  - components gain `result`, `overshootStartedAt` and `overrideRequest`;
  - 5 new event types;
  - `liveTransition` (open, close, drop request);
  - `withCleared`, `withOverrideRequest`;
  - `overrideComponent` (an OVERRIDDEN confirmation plus the OVERRIDE event);
  - confirm and quit clear the episode and the request.

**Application**
- [x] `application/pin-hasher.ts` (port) and `infrastructure/scrypt-pin-hasher.ts`:
  - `node:crypto` scrypt (N 16384, r 8, p 1), random 16-byte salt;
  - `timingSafeEqual`;
  - a malformed hash is refused, not thrown.
- [x] `application/component-commands.service.ts`:
  - **`requestOverride`:** sequence → container and identity → re-read → applicability → OVERRIDE_REQUESTED.
  - **`cancelOverride`:** idempotent; OVERRIDE_CANCELLED only when a request existed.
  - **`override`:**
    - checks run: sequence → reason → container and identity → re-read → applicability → PIN;
    - an unknown supervisor is verified against a dummy hash and answered like a wrong PIN;
    - a wrong PIN writes OVERRIDE_REFUSED without the PIN;
    - success saves the record, OVERRIDE and COMPONENT_CONFIRMED in one transaction, then runs the post-commit tare;
    - the log line gives the reason's length, never its text.
  - Confirm and request share the new `assertConfirmable` and `readAndEvaluate` helpers.
  - Re-tare now clears the episode and the request.
- [x] `application/live-evaluation.service.ts`:
  - opens an episode on the first OVER reading, through a conditional write (one OVERSHOOT event even with several screens polling);
  - closes it when the weight leaves OVER;
  - drops a request once the weight is back in the band;
  - reports `overrideRequest`.

  Writes happen only on transitions; a failed write is logged as a warning and never breaks the live answer.
- [x] `application/session-view.ts`: components gain `result` (read from the record by a join) and `overrideRequest`.
- [x] `application/session.service.ts`: `listSupervisors` (id, name, default; never a hash).
- [x] `infrastructure/session.repository.ts`:
  - `openOvershoot`: a conditional update plus the event, in one transaction;
  - `clearLiveState`;
  - the record result is included, and the new fields are mapped.
- [x] `infrastructure/supervisor.repository.ts` (new): `list`, `findWithHash`, `findName`.

**API**
- [x] `GET /api/station/supervisors`.
- [x] `POST …/components/{seq}/override-request` and `POST …/override-request/cancel` (Deviation 1).
- [x] `POST …/components/{seq}/override`, body `{ supervisorId, pin, reason }`; `201` with the confirm shape. The record carries `supervisor { supervisorId, name }` and `overrideReason`.
- [x] `OverrideDto`:
  - PIN 4-12 digits;
  - reason trimmed, non-empty, at most 200 characters, printable characters only;
  - the validation messages never contain the submitted value.
- [x] New error codes: `OVERRIDE_NOT_APPLICABLE` (409), `INVALID_SUPERVISOR_PIN` (403).
- [x] DTOs: the evaluation's new fields; `overrideRequest` on the session and live views; the record's override fields.

**Tests** (57 new)
- [x] `domain/override-policy.spec.ts`:
  - surplus and % (96.4 g → 2 400 / 26; 94.5 OK / 94.6 → 600 / 6; the rounding boundaries);
  - the evaluation while over;
  - applicability on both sides and every blocked case;
  - the decision; recovery actions.
- [x] `domain/weighing-session.spec.ts` (+6): `liveTransition` (open, once, close, offline, request drop), `withCleared` / `withOverrideRequest`, quit clearing, and the override record and events.
- [x] `infrastructure/scrypt-pin-hasher.spec.ts`: format, salted, verify right and wrong, malformed hashes.
- [x] `test/weighing-override.api.spec.ts` (Supertest, real database and dummies), 23 tests:
  - the supervisor list without hashes;
  - **Step 24:** 96.4 g surplus / % / actions, normal confirm `422`; 94.5 / 94.6;
  - removing material into the band; one OVERSHOOT per episode, with concurrent polls and after a dip back; re-tare starts a new episode;
  - no target changes;
  - request: `409` in band, show/cancel/idempotent, dropped in band;
  - override:
    - `409` in band, `403` wrong PIN with OVERRIDE_REFUSED, unknown supervisor → `403`;
    - `400` cases;
    - `201` OVERRIDDEN with progression and both events;
    - 93.4 g under the band → `201`;
    - wrong dyestuff → `409`, over capacity → `422`, offline → `503`.
  - **PIN absence:** a capturing logger on every level, plus `console`, `stdout` and `stderr`, response bodies and audit events, for a wrong, a malformed, an unknown-supervisor and a right attempt.
- [x] `test/insert-only.db.spec.ts` (+4): the CHECK refuses three inconsistent combinations and accepts a valid OVERRIDDEN row.
- [x] Updated: bolt 007/010 fixtures and exact-match expectations for the new fields; `test-db.ts` resets supervisors and gains `addTestSupervisor` (the PIN is generated per run, none written in the tests).

### Key Decisions

- **The live view's writes never fail the live answer.** A database hiccup in the episode write is logged as a warning, and the operator still sees the weight.
- **The OVERSHOOT event's weight is the reading that opened the episode** (target + surplus while OVER).
- **The override reason is trimmed** by the DTO and checked again by the service, so an all-space reason is refused on every path.

### Deviations from Plan

1. **Cancel is `POST …/override-request/cancel`, not `DELETE …/override-request`.**
   - Bolt 006's guard test (C-01) fails on any `PUT`, `PATCH` or `DELETE` in the station API, so that no route can edit or delete a recipe.
   - I kept that guard instead of loosening it. A `POST` action also matches the API convention that actions are sub-resources.
2. **Two migrations instead of one.**
   - Prisma generated the supervisor FK as `ON DELETE SET NULL`, which would try to update an insert-only record. My fix to the schema didn't apply before the migration ran.
   - The dev database can't be reset by an agent (Prisma asks for your consent), so a second small migration switches the FK to `RESTRICT`.
3. **The training supervisor and PIN are my choice, for your review.** No document names a supervisor. I seeded a neutral **"Training Supervisor" (`SUP-01`)** with training PIN **2468** (T-03: a dummy). The PIN is written only in the README; the seed holds its hash.
4. **`buildRecord`'s override argument is required** (it had a default that no caller used), so the domain stays at 100 % branch coverage.

### Dependencies Added

None. Hashing uses `node:crypto`.

### Developer Notes

- **Migrations:** both are applied to the dev database. The test database gets them through the test global setup.
- **The dev database seed has the supervisor;** `npm run db:seed` refreshes it.
- **The client does not use the new fields yet;** bolt 013 brings the overshoot panel and the PIN dialog.
- **Planned for the Test stage:**
  - `npm run test:process`;
  - a coverage run;
  - `evidence/STEP-24-overshoot-test.png` (the Step 24 test run, rendered);
  - completing the test section of `STEP-24-overshoot-decision.md`.

  `STEP-24-overshoot-ui.png` comes with bolt 013.
