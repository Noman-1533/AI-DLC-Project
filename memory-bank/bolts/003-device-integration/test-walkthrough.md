---
stage: test
bolt: 003-device-integration
created: 2026-11-06T06:40:29Z
---

## Test Report: device-integration (bolt 003)

### Summary

- **Tests**: 213/213 passed (server Jest 211 in 14 suites, client Vitest 2)
- **Coverage (server, Jest)**: 99.65% lines, 99.53% statements, 99.33% functions, 84.18% branches. New code: 100% lines; the weight model, scale service and scale gateway also 100% branches.
- **Quality gate**: `npm run check` green (Prettier, ESLint type-aware, TypeScript, Jest, Vitest)
- **Defects found and fixed in this stage**: 3 (see Issues Found)

### Test Files

New or extended in this bolt:

- [x] `server/src/modules/dummy-devices/scales/simulated-scale.spec.ts` - weight model with a fake clock (26 tests):
  - **Dispense:** rises fast then eases and settles exactly at 94 200 mg; unstable while moving; one late read equals reading every tick; retargets mid-ramp; already-there settles at once.
  - **Overshoot and remove:** 96.4 g; 96.4 → 94.4 g monotonically; eases to 0.
  - **Set-weight:** 93 400 / 93 500 / 94 000 / 94 500 / 94 600 mg read back exactly.
  - **Tare and net:** tare makes the next reading 0; negative net when the container is lifted; gross never below 0.
  - **Capacity and resolution:** held at capacity and flagged; **new:** not flagged while still rising; flag clears when material is removed; 100 mg and 1 g rounding, including set-weight on the floor scale.
  - **New - time edge cases:** tare while moving (plan decision 6); a 1-hour gap between reads settles in bounded work (< 20 ms); a clock stepping backwards changes nothing.
  - Two scales are independent.
- [x] `server/test/dummy-scale.api.spec.ts` - Supertest with a fake clock, stories 001 and 002 (33 tests):
  - **Read side:** list with class, capacity and resolution; the full reading shape; status online with the stability flag; tare → 0 then net readings; negative net; scale independence; 404 `SCALE_NOT_FOUND` on four endpoints.
  - **Simulation:** five boundary weights; dispense, overshoot, remove, capacity; **new:** no overload flag while rising, 1 g rounding on `scale-32kg`, tare while moving; eight invalid bodies → 400.
  - **Reset:** every scale back to 0 g, stable, tare cleared; the reset names `orgatex` and `scales`.
  - **Timing:** p95 of 100 sequential reads under 100 ms.
  - **Swagger:** scale API tagged as the dummy, the four simulation controls tagged training-only.
- [x] `server/test/scale-gateway.api.spec.ts` - `SCALE_GATEWAY` over real HTTP on a random port (5 tests): the token is bound to `DummyScaleAdapter` with the config defaults; list, status, weight and tare through the contract; 404 → `SCALE_NOT_FOUND`; an unreachable service → 503 `SCALE_UNAVAILABLE`.
- [x] `server/src/modules/scale-gateway/dummy-scale.adapter.spec.ts` - adapter with stubbed fetch (9 tests): URLs and methods; 404 mapping; 5xx, network error, timeout and non-Error rejection → `SCALE_UNAVAILABLE`; **extended:** malformed status and a `null` body are rejected too.
- [x] `server/test/architecture.spec.ts` - 8 rules: production-path code never mentions `_sim` (all dummy modules exempt); only `app.module.ts` imports `dummy-devices`; the scale gateway never uses the database.
- [x] `server/test/seed-scenario.spec.ts` - 10 tests: the two seeded scales; a duplicate scale id, an unknown class, and a fractional or zero resolution are rejected.
- [x] `server/test/dummy-orgatex-sim.api.spec.ts` - the reset response now includes `scales`.

The OrgaTEX suites from bolts 001-002 still pass unchanged (apart from the scenario import path).

### Acceptance Criteria Validation

**Story 001 - read live weight and tare**
- ✅ **`GET /api/scales` lists both scales with class, capacity and resolution**: API test + live evidence
- ✅ **94.2 g net → `{ scaleId, weightMg: 94200, isStable, timestamp }`**: API test (exact body) + live evidence
- ✅ **Tare → 200 and the next net reading is 0 mg**: API + model tests, live (214 g container)
- ✅ **The two scales are independent (IR-14)**: API + model tests, live
- ✅ **p95 well under 100 ms at ~10 Hz**: 100 sequential reads, p95 < 100 ms
- ✅ **WeighingMS reads through `ScaleGateway` → `DummyScaleAdapter` over HTTP (SC-1)**: gateway test over real HTTP + architecture rules

**Story 002 - simulate dispense and exact weight**
- ✅ **Dispense rises fast, eases, settles at 94.2 g, stable**: model + API tests; live run settled in about 2 s
- ✅ **Overshoot settles at target + 4.8 × tol (96.4 g)**: model + API tests, live
- ✅ **Set-weight 93 400 / 93 500 / 94 000 / 94 500 / 94 600 reads back exactly**: model + API tests, live
- ✅ **Remove eases 96.4 g down to 94.4 g**: model + API tests, live
- ✅ **`isStable` false while changing, true once settled**: model + API tests

### Issues Found

1. **Overload flag raised too early (fixed).** `isOverCapacity` became true the moment an over-capacity dispense started, so a reading of a few grams claimed overload. Now it is true only once the load is held at capacity, and it clears when material is removed. The new tests failed before the fix; live, a reading at 1 197 g while rising reports `false` and the settled 3 000 g reading reports `true`.
2. **Status replies not checked by the gateway (fixed).** The adapter checked weight readings but passed any status reply through. A malformed status now becomes `SCALE_UNAVAILABLE`.
3. **`null` reply body crashed the adapter (fixed).** A JSON `null` raised a TypeError instead of `SCALE_UNAVAILABLE`. All three reply shapes are now checked safely.

### Notes

- The branch gaps left in the two scale controllers are TypeScript decorator metadata, not untested logic.
- An over-capacity reading shows the capacity value with the flag set; what the station UI shows for it is decided in its own bolt.
- Offline and stale detection (story 003) and the scanner (story 004) belong to bolt 004.
