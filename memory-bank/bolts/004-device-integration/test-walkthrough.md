---
stage: test
bolt: 004-device-integration
created: 2026-11-06T13:54:00Z
---

## Test Report: device-integration (bolt 004)

### Summary

- **Tests**: 281/281 passed (server Jest 279 in 18 suites, client Vitest 2)
- **Coverage (server, Jest)**: 99.71% lines, 99.62% statements, 99.45% functions, 84.78% branches. New code: 100% lines; the scale fault, scale service, scanner service, scanner DTO and both gateway adapters also 100% branches.
- **Quality gate**: `npm run check` green (Prettier, ESLint type-aware, TypeScript, Jest, Vitest)
- **Defects found in this stage**: none. The review added 9 edge-case tests; all passed against the Implement code unchanged.

### Test Files

New or extended in this bolt:

- [x] `server/test/dummy-scale-fault.api.spec.ts` - Supertest with a fake clock, story 003 on the dummy side (18 tests):
  - **Offline:** weight and tare → 503 `SCALE_UNAVAILABLE`, status `online: false`; scale-32kg unaffected; a refused tare changes nothing.
  - **Stale:** reading and timestamp frozen while the clock and the model move on; tare while stale reaches the model; stale twice keeps the first freeze; **new:** stale off and on again freezes a new, current reading; **new:** offline wins over stale, and clearing only offline serves the frozen reading.
  - **Recovery and flapping:** a dispense started during the fault is visible, settled, after recovery; each flap is reflected; read-back; the training reset clears every fault.
  - **Validation:** four invalid bodies → 400; unknown scale → 404 on read and set. **Swagger:** training-only tag and the documented 503.
- [x] `server/test/dummy-scanner.api.spec.ts` - Supertest, story 004 (25 tests): starts online with no scan; scan recorded and returned as `code\n` keystrokes; scan log in order and last scan in status; **extended:** ten invalid bodies → 400 and nothing recorded (now also tab, a control character and `null`); **extended:** 1-character, 64-character, non-ASCII and EAN-13 codes accepted unchanged; fault → offline and 503 `SCANNER_UNAVAILABLE`, scan not recorded; restore; read-back; fault validation; reset; Swagger.
- [x] `server/test/scale-gateway.api.spec.ts` - `SCALE_GATEWAY` over real HTTP with a shared fake clock (10 tests): offline → `SCALE_UNAVAILABLE` at once and status offline, other scale unaffected; stale fresh at 2 000 ms and offline at 2 001 ms; recovery with the weight intact; **new:** stale recovery is online again at once; flapping.
- [x] `server/test/scanner-gateway.api.spec.ts` - `SCANNER_GATEWAY` over real HTTP (4 tests): binding from config; online → offline → online; last scan; unreachable → 503 `SCANNER_UNAVAILABLE`.
- [x] `server/src/modules/scale-gateway/dummy-scale.adapter.spec.ts` - stubbed fetch and a fake clock (16 tests): 2 000 ms accepted, 2 001 ms → `stale reading (2001 ms)`; the tare answer is checked too; status online only while readings are fresh; 503 on the freshness read → offline; offline status passed through without a weight read; `SCALE_NOT_FOUND` propagates; an invalid timestamp is a malformed reply.
- [x] `server/src/modules/scanner-gateway/dummy-scanner.adapter.spec.ts` - stubbed fetch (8 tests): URL and method; offline passed through, missing last scan → `null`; 503, network error, non-Error rejection, invalid JSON, `null` body and non-boolean `online` → `SCANNER_UNAVAILABLE` with the reason.
- [x] `server/test/architecture.spec.ts` - the "gateway never uses the database" rule runs for both gateways.
- [x] `server/test/dummy-orgatex-sim.api.spec.ts` - the reset names `orgatex`, `scales` and `scanner`.

The suites from bolts 001-003 pass unchanged.

### Acceptance Criteria Validation

**Story 003 - detect scale offline**
- ✅ **Offline fault → dummy endpoints 503 `SCALE_UNAVAILABLE`, status offline**: API tests + live evidence
- ✅ **Through `ScaleGateway`: `SCALE_UNAVAILABLE` and reported offline within ≤ 2 s**: offline is reported on the first read; gateway test over real HTTP + adapter tests
- ✅ **Readings that stop updating (stale > 2 s) are treated as offline**: fake-clock tests at 2 000 / 2 001 ms in the adapter and through the real gateway; live: timestamp frozen, reading 2 117 ms old
- ✅ **scale-32kg unaffected while scale-3kg is offline**: API + gateway tests, live
- ✅ **Fault cleared → online again with the simulated weight intact**: API + gateway tests (offline and stale recovery), live (96.4 g)
- ✅ **Edge case, flapping: each change reflected**: API + gateway tests

**Story 004 - scanner status and scan injection**
- ✅ **Status through `ScannerGateway` reports online**: gateway test over real HTTP + live
- ✅ **Injected scan delivered as a keyboard-wedge scan (code + Enter)** - *server side*: the scan is recorded and its keystrokes are `code\n` (API tests, live). Per plan decision 4 the browser listener and its client test are delivered with the station UI (bolts 008-009).
- ✅ **Fault → status offline; scans refused with 503 `SCANNER_UNAVAILABLE`**: API + gateway tests, live
- ✅ **Fault cleared → online**: API + gateway tests, live
- ✅ **Edge case, empty code → 400 `VALIDATION_FAILED`**: API test, live

### Issues Found

None. The edge cases reviewed in this stage (stale re-freeze, offline and stale together, stale-only recovery through the gateway, scan codes with tab, control characters, non-ASCII and 1 character) all behaved as planned.

### Notes

- The branch gaps in the two scanner controllers are TypeScript decorator metadata, not untested logic (as in bolt 003).
- Story 004 AC2 is closed here server-side only; its browser half and client test remain owed by bolts 008-009.
- Each stale poll logs one error line in the adapter; the station UI bolt decides the poll rate.
