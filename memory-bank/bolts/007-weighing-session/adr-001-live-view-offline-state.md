---
bolt: 007-weighing-session
created: 2026-11-10T11:47:00Z
status: accepted
superseded_by:
---

# ADR-001: The live view reports an unavailable scale as a state (200), not as an error (503)

## Context

The Weigh screen polls `GET /api/station/sessions/{sessionId}/live` about ten times a second (tech-stack, live weight). The API conventions answer `503 SCALE_UNAVAILABLE` when a device is unavailable. D-13 requires that a scale fault shows "SCALE OFFLINE" with confirmation disabled, detected within 2 s. That is a normal, expected state of the screen, not a failed request. Story 003 AC7 also requires the server to decide everything (zone, remaining, can-confirm), so the screen must not invent a state when a call fails.

## Decision

While the session's selected scale is unavailable, the live view answers `200` with:
- `scale.online: false` and the gateway's `errorCode` (`SCALE_UNAVAILABLE`);
- `reading: null`;
- `evaluation.canConfirm: false` and `blockedBy: SCALE_OFFLINE`;
- `zone: null`.

The target, band and bar max are still filled in, so the screen keeps its layout.

The exception covers **only this polled read**. Every other endpoint keeps the convention:
- session start, and later tare and confirm, answer `503` for an unavailable device;
- `404` and `409` on the live view itself (unknown session, session not ACTIVE) stay errors.

## Rationale

The status is part of the answer the screen needs: "the scale cannot be read right now, so you cannot confirm." Expressing it as data keeps every rule on the server. It also keeps the polling loop simple (no error branch that has to rebuild state) and puts the "why blocked" reason in one field.

### Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|--------------|
| `503 SCALE_UNAVAILABLE` from the live view (the convention) | Uniform with other endpoints | The polled screen must turn an HTTP error into a UI state and decide `canConfirm` itself; a 503 every 100 ms floods logs and the browser console | Moves a rule to the client (story 003 AC7) and makes a routine state look like a failure |
| Client reads `GET /api/station/status` separately and combines it | No special case in the live view | Two polls that can disagree; the client again decides whether confirm is allowed | Splits one decision across two calls |
| `200` with an offline state (chosen) | One call, one source of truth, server decides | A documented exception to the 503 convention | - |

## Consequences

### Positive

- The Weigh screen renders "SCALE OFFLINE" straight from the response; the confirm button follows `canConfirm`.
- The offline path is testable at API level with the dummy scale's fault switch.

### Negative

- One endpoint deviates from the "unavailable device → 503" convention, so the exception has to be known; it is recorded here and in the API conventions.

### Risks

- A future endpoint could copy the pattern where an error is the right answer. Mitigation: the API conventions limit the exception to polled read models that carry a device state.

## Related

- **Stories**: 004/003 (evaluate weight against tolerance), 004/002 (selected scale offline: no fallback), 006/003 (Weigh screen live readout)
- **Requirements**: D-13, FR-9, NFR-1 intent (≥ 10 Hz)
- **Standards**: add to `api-conventions.md` Status Codes: "polled read models report device availability in the body (ADR-001)"
- **Previous ADRs**: none
