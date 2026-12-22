---
unit: 004-weighing-session
bolt: 012-weighing-session
stage: design
status: complete
updated: 2026-12-22T16:29:40Z
---

# Technical Design - Weighing Session (bolt 012 slice)

This design turns the approved domain model (`ddd-01-domain-model.md`) into endpoints, tables and module changes. The model's decisions 2-9 are approved, and Workbook Step 24 is decided: **Option A** (block and recover, no recalculation), surplus **above target** (U-08), override on **both sides** of the band (U-02).

It extends bolt 007's and bolt 010's designs and follows ADR-001 to ADR-004 and the standards in `memory-bank/standards/`. No source code was read in this stage.

## Architecture Pattern

Unchanged: a modular monolith with light hexagonal layering in `server/src/modules/weighing/`. The new commands follow bolt 010's shape:

```text
load session → sequence checks → (validation) → device call outside any transaction
→ domain decision → one transaction (state + record + audit) → post-commit tare → answer
```

The only new idea is a **conditional write from the live view**: the overshoot episode (model decision 2).

## Layer Structure

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ Presentation  weighing.controller.ts  + override-request (POST, DELETE),       │
│                                        override (POST), GET supervisors        │
│               dto: OverrideDto { supervisorId, pin, reason }                   │
├──────────────────────────────────────────────────────────────────────────────┤
│ Application   component-commands.service.ts + requestOverride, cancelOverride, │
│                                               override                         │
│               live-evaluation.service.ts    + overshoot episode, request       │
│               session.service.ts            + listSupervisors                  │
├──────────────────────────────────────────────────────────────────────────────┤
│ Domain        surplus-policy.ts       NEW  surplusMg (U-08), surplusPctTenths  │
│               override-policy.ts      NEW  applicability, recovery actions     │
│               weight-evaluation.ts    + surplusPctTenths, recoveryActions,     │
│                                         overrideAvailable                      │
│               weighing-session.ts     + overrideComponent, episode open/close, │
│                                         request / cancel                       │
│               weighing-record.ts      + OVERRIDDEN with supervisor and reason  │
├──────────────────────────────────────────────────────────────────────────────┤
│ Infrastructure supervisor.repository.ts NEW  list(), findWithHash()            │
│               scrypt-pin-hasher.ts      NEW  PIN_HASHER port (node:crypto)     │
│               session.repository.ts   + openOvershoot / closeEpisodeAndRequest │
│                                         (conditional), record fields           │
│               supervisor-master.loader.ts NEW  seed loader (hash only)         │
└──────────────────────────────────────────────────────────────────────────────┘
```

`domain/` still imports nothing from NestJS, Prisma or `node:crypto`. Hashing sits behind a `PIN_HASHER` port.

## API Design

New routes, under bolt 010's component resource.

| Endpoint | Method | Request | Success | Errors |
|----------|--------|---------|---------|--------|
| `/api/station/supervisors` | GET | - | `200 { items: [{ supervisorId, name, isDefault }] }` (never a hash) | - |
| `/api/station/sessions/{sessionId}/components/{seq}/override-request` | POST | - | `200 { seq, overrideRequest: { requestedAt, operatorId }, weightMg }` | 404 · 409 sequence · 409 CONTAINER_MISSING / IDENTITY_NOT_VERIFIED / OVERRIDE_NOT_APPLICABLE · 422 OUT_OF_RANGE · 503 SCALE_UNAVAILABLE |
| `/api/station/sessions/{sessionId}/components/{seq}/override-request` | DELETE | - | `200 { seq, overrideRequest: null }`; idempotent (no request → 200, no event) | 404 · 409 sequence |
| `/api/station/sessions/{sessionId}/components/{seq}/override` | POST | `{ supervisorId, pin, reason }` | `201 { record, session, nextTare }`, the same shape as confirm; `record.result` is OVERRIDDEN and the record has `supervisor { supervisorId, name }` and `overrideReason` | 400 VALIDATION_FAILED · 403 INVALID_SUPERVISOR_PIN · 404 · 409 sequence / CONTAINER_MISSING / IDENTITY_NOT_VERIFIED / OVERRIDE_NOT_APPLICABLE · 422 OUT_OF_RANGE · 503 SCALE_UNAVAILABLE |

**Extended answers:**
- **`evaluation`** (live view) gains:
  - `surplusPctTenths` (an integer; 0 unless OVER);
  - `recoveryActions`: `["REMOVE_MATERIAL","RETARE","QUIT","SUPERVISOR_OVERRIDE"]` while OVER, else `[]`;
  - `overrideAvailable` (boolean).
- **LiveView** gains `overrideRequest: { requestedAt, operatorId } | null`.
- **SessionView** components gain `overrideRequest` (same shape), and `result` (`IN_TOLERANCE` | `OVERRIDDEN` | null). The result is read from the component's record, so the rail can mark an overridden component.

**Status codes:**
- Confirm-like answers stay `201` (a record is created).
- A wrong PIN is `403`: the caller is identified, but not authorised for this action.
- **An unknown `supervisorId` also gets `403 INVALID_SUPERVISOR_PIN`.** It is not told apart from a wrong PIN, and it writes OVERRIDE_REFUSED as well.
- "No longer applicable" is `409`, as in story 009, so the UI offers a normal confirm.

**Validation** (`OverrideDto`, before any database access):
- `supervisorId`: string, 1-64 characters.
- `pin`: string of **4-12 digits**.
- `reason`: string, **non-empty after trimming, at most 200 characters**, printable characters only.
- No validation message may contain the submitted value. The class-validator messages used don't interpolate `$value`; a test covers it.

## Data Persistence

One migration in schema `weighingms`.

| Table | Change | Notes |
|-------|--------|-------|
| `supervisor` | **New**: `supervisor_id` text PK, `name` text, `pin_hash` text not null, `is_default` bool | Seeded from the training scenario's `weighingms.supervisors`. The seed file holds **only the hash**; the training PIN is written in the training notes (README), never in code or logs (T-03, D-12). |
| `session_component` | **Add** `overshoot_started_at` timestamptz null; `override_requested_at` timestamptz null; `override_requested_by` text null | Working state (mutable). The episode is open while `overshoot_started_at` is not null. |
| `weighing_record` | **Add** `supervisor_id` text null (FK → supervisor), `override_reason` text null. `weighing_result` enum **+ OVERRIDDEN** | Raw-SQL `CHECK`: `(result = 'OVERRIDDEN') = (supervisor_id IS NOT NULL AND override_reason IS NOT NULL)`. It follows ADR-002's pattern (a comment on the model plus a DB test). Still insert-only (ADR-004 trigger). |
| `audit_event` | New `type` values: OVERSHOOT, OVERRIDE_REQUESTED, OVERRIDE_CANCELLED, OVERRIDE, OVERRIDE_REFUSED | `type` is text: no migration. Payloads as in the model; **never a PIN or hash**. |

**Overshoot episode (live view, at most one per episode):**
- **Open:** one transaction does `UPDATE session_component SET overshoot_started_at = now WHERE session_id = … AND seq = … AND state = 'ACTIVE' AND overshoot_started_at IS NULL`. If exactly one row is updated, it inserts OVERSHOOT; if 0, another poll already opened it, and nothing more is written.
- **Close:** when the loaded row shows an open episode or a request and the reading is no longer OVER, or back within tolerance for a request, one conditional `UPDATE` clears them. There is no event (model decision 2).
- **Cost:** writes happen only on these transitions, never on an ordinary 10 Hz poll.
- **Re-tare, quit, confirm and override** clear `overshoot_started_at` and the request in their own transaction (bolt 010's conditional component update).

## PIN handling (NFR-12, NFR-13, T-03)

| Concern | Approach |
|---------|----------|
| Hash | `node:crypto` **scrypt** (N = 16384, r = 8, p = 1, 32-byte key) with a random 16-byte salt, stored as `scrypt$16384$8$1$<salt b64>$<hash b64>`. No new dependency. |
| Verify | Recompute and compare with `timingSafeEqual`. An unknown supervisor is verified against a fixed dummy hash, so the timing does not reveal which supervisors exist. |
| Never logged | The DTO is not logged; no log line mentions `pin`; errors never carry the body; audit payloads list fields explicitly (no spreading of the request). |
| Never returned | No response type has a `pin` or `pinHash` field; the supervisor list maps id, name and default only. |
| Tests | A log-capture test (all Nest logger output and console during a wrong-PIN and a right-PIN override) asserts the PIN string never appears. Response bodies, audit payloads and validation errors are checked the same way. |
| Training PIN | One seeded supervisor. The PIN value is documented for trainees in the README's training section. The seed tool computes the hash when the scenario is regenerated. |

## Security Design

| Concern | Approach |
|---------|----------|
| Authorization | Training grade: the supervisor PIN is the only privileged check (T-03). No lockout (model decision 9). |
| Trust boundary (T-05) | The override takes **no weight** from the client; the server re-reads the scale and decides applicability. |
| Bypass | An override cannot skip sequence, container or identity checks (model decision 5); a wrong dyestuff can't be overridden. |
| Input validation | As listed under API Design; `400` before any database access. |

## NFR Implementation

| Requirement | Design Approach |
|-------------|-----------------|
| NFR-3 durability | The override's `201` comes after the commit (as bolt 010); the process test is extended to an override |
| NFR-6 fixed point | `surplusPctTenths` = ⌊(surplus × 1000 + ⌊target / 2⌋) / target⌋: integers only |
| NFR-7 immutability | OVERRIDDEN records are insert-only (ADR-004); the CHECK keeps their fields consistent |
| NFR-12 / NFR-13 | See PIN handling |
| Performance | The live view adds no query and writes only on episode transitions |

## Error Handling

New codes, added to `ERROR_HTTP_STATUS`:

| Situation | Code | HTTP | `details` |
|-----------|------|------|-----------|
| Override while within tolerance (or no reading out of tolerance) | `OVERRIDE_NOT_APPLICABLE` | 409 | `{ seq, weightMg, minMg, maxMg }` |
| Wrong PIN or unknown supervisor | `INVALID_SUPERVISOR_PIN` | 403 | `{ seq }`: no supervisor echo, no PIN |

**Logging:**
- **info:** overshoot detected (batch, seq, weight, surplus), override requested / cancelled, override approved (batch, seq, record, supervisor and the reason's length, not its text: decision 6).
- **warn:** override refused (batch, seq, supervisor id).
- Never the PIN.

## External Dependencies

None new. The override uses `SCALE_GATEWAY.readWeight` and the tare on activation, as confirm does.

## Testing Approach (detailed in the Test stage)

- **Domain** (100 % branches):
  - surplus and % (96.4 g → 2 400 mg, 26 tenths; 94.5 ok / 94.6 over; the rounding boundaries);
  - recovery actions;
  - applicability on both sides (93.4 g and 94.6 g yes; 94.0 g no; out of range, identity or container blocked → no);
  - the OVERRIDDEN record snapshot;
  - the episode open/close rules; request rules.
- **Application** (mocked ports): every check in order; a wrong PIN writes OVERRIDE_REFUSED only; an unknown supervisor is treated like a wrong PIN; `503` writes nothing; the post-commit tare.
- **API** (Supertest on the real database and the dummies):
  - **Step 24:** 96.4 g → `surplusMg` 2 400, `surplusPctTenths` 26, the recovery actions, normal confirm `422`;
  - removal back into the band → `canConfirm` true;
  - one OVERSHOOT per episode, even with polls in a row, and a new one after a dip back;
  - override `409` in band, `403` wrong PIN (refused event, no record), `400` empty reason, `201` OVERRIDDEN, with progression and both events;
  - the request shown in the session and live views; cancel;
  - an under-tolerance override (93.4 g).
- **DB:** the CHECK constraint (OVERRIDDEN without a supervisor is refused; IN_TOLERANCE with one is refused).
- **Security:** the log-capture test, response and audit scans for the PIN.
- **Evidence:**
  - `STEP-24-overshoot-decision.md` (ADR stage);
  - `STEP-24-overshoot-test.png`: the Step 24 test run, rendered (Test stage);
  - `STEP-24-overshoot-ui.png` needs the overshoot panel, so it comes with bolt 013.

## Decisions for this design (for review at this checkpoint)

1. **Routes:** `POST`/`DELETE …/override-request` for the request, and `POST …/override` (`201`, the confirm shape) for the supervisor's approval. `GET /api/station/supervisors` feeds the PIN dialog's picker.
2. **An unknown supervisor is answered like a wrong PIN** (`403 INVALID_SUPERVISOR_PIN`, an OVERRIDE_REFUSED event), and verified against a dummy hash, so the answer and its timing don't reveal which ids exist.
3. **PINs: scrypt from `node:crypto`**, salted, verified with `timingSafeEqual`, behind a `PIN_HASHER` port. The seed carries only the hash; the training PIN is written in the README. → **ADR candidate.**
4. **The live view writes the overshoot episode** with a conditional update, only on transitions. The same mechanism clears a stale override request when the weight comes back into the band. → **ADR candidate** (a GET that writes).
5. **The OVERRIDDEN record gets two nullable columns and a raw-SQL CHECK**, rather than a separate override table. The authoriser and reason are part of the immutable proof of that weighing, and the CHECK keeps them consistent.
6. **The override reason is written in the OVERRIDE audit event and on the record, but not in log lines** (only its length). Free text could contain personal data, and the audit trail is the place for it.
7. **A request is not required before an override,** and a wrong PIN leaves the request open. The request is a visible status for the other screens, not a gate.
8. **The session view reads `result` from each component's record** (a join), so no copy of the result is stored on the component.
9. **The Workbook Step 24 rule is recorded as an ADR** (overshoot resolution: block and recover, no recalculation, surplus above target, override on both sides), together with `evidence/STEP-24-overshoot-decision.md`. → **ADR candidate (planned by the bolt).**
