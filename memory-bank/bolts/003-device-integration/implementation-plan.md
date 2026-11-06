---
stage: plan
bolt: 003-device-integration
created: 2026-11-06T06:11:22Z
---

## Implementation Plan: device-integration (bolt 003)

### Objective

Deliver the Dummy Scale (Workbook Step 16, Scale part):

- the four scale endpoints for `scale-3kg` and `scale-32kg`;
- a deterministic simulated weight model, driven by training-only controls under `/api/_sim/scales/...`;
- `SCALE_GATEWAY` with a `DummyScaleAdapter` that calls the scale API over HTTP (SC-1).

This is a training contract and makes no claim about the real scale indicators (A-05). Offline detection and the scale fault switch are bolt 004.

### Stories in scope

- **001-read-live-weight-and-tare** (Must): FR-9, DB-4 read/tare, NFR-1, NFR-6, IR-10/11/12/14
- **002-simulate-dispense-and-exact-weight** (Must): DB-4 simulation, T-02, prototype rules R-11/R-12

---

### 1. What will change?

1. **Scale API** (new module `dummy-devices`; the scanner joins it in bolt 004)
   - `GET /api/scales` returns `{ items: [{ scaleId, class, capacityMg, resolutionMg }] }`.
   - `GET /api/scales/:scaleId/status` returns `{ scaleId, online, isStable }`. `online` is always true until bolt 004 adds the fault switch.
   - `GET /api/scales/:scaleId/weight` returns `{ scaleId, weightMg, isStable, isOverCapacity, timestamp }`.
   - `POST /api/scales/:scaleId/tare` makes the current gross weight the tare and returns 200 with the new reading (net 0).
   - An unknown scale returns `404 SCALE_NOT_FOUND`.
2. **The weight model** (in memory, one per scale, independent of each other, IR-14)
   - The model holds a gross weight, a tare and an optional target it is moving towards. The reported net weight is gross − tare, in integer mg.
   - **Movement rule** (reimplemented from the prototype description, not copied, WB-20): every 34 ms the gross weight moves towards its target by max(0.4% of the target net weight, 5.5% of what remains). When what remains is no bigger than that step or the scale resolution, it snaps exactly onto the target and becomes stable.
   - **Computed on demand:** the weight is worked out from the injected clock each time it is read, with no background timer. Tests can therefore advance time and get exact, repeatable values.
   - `isStable` is false while moving and true once settled. It is shown but does not gate anything (T-05 / U-07).
   - **Resolution:** readings are rounded to the scale's resolution (see decision 2).
   - **Negative net weight** (container lifted after tare) is reported as it is (U-09).
   - **Over capacity:** gross weight is limited to capacity and `isOverCapacity` becomes true.
3. **Training controls** (`/api/_sim/scales/:scaleId/...`; all values are net mg; each returns 200 with the current reading)
   - `dispense { landingMg }` ramps from the current weight to `landingMg`. A new dispense during a ramp retargets from wherever the weight is.
   - `overshoot { targetMg, toleranceMg }` ramps to target + 4.8 × tolerance (R-12), so Yellow RGB lands at 96.4 g.
   - `set-weight { weightMg }` jumps there at once and is stable, so the next reading is exactly that value. This is for the 93.4 / 93.5 / 94.0 / 94.5 / 94.6 g boundary tests.
   - `remove { weightMg }` ramps down by that amount, so 96.4 g eases to 94.4 g.
4. **Training reset:** the scales join `POST /api/_sim/reset` (registry from bolt 002). Every scale returns to 0 g gross, no tare, stable.
5. **Seed:** the two scales are added to the single scenario file, as DB-2 requires ("scales `scale-3kg` (3 kg precision) and `scale-32kg` (32 kg floor)").
   - The scenario reader (types, file path, validation) moves from `dummy-orgatex/infrastructure` to `shared/training-scenario`, so both dummies can read the one file without importing each other.
   - `dummy-orgatex` keeps only its database loader.
   - `evidence/STEP-17-dummy-data.json` is refreshed as a copy of the extended file.
6. **Gateway:** `ScaleGateway` (`listScales`, `getStatus`, `readWeight`, `tare`), the `SCALE_GATEWAY` token, and `DummyScaleAdapter` configured from `SCALE_BASE_URL` and `SCALE_TIMEOUT_MS`.
   - **Error mapping:** 404 `SCALE_NOT_FOUND` passes through. Network errors, timeouts, 5xx and malformed bodies become `503 SCALE_UNAVAILABLE`.
   - **Out of this bolt:** the ≤ 2 s offline/stale detection is bolt 004.
7. **Clock:** a `CLOCK` provider (`now()` in ms), so tests use a fake clock instead of real waiting.

### 2. Which files will be created or modified?

**Seed and shared**

| File | Change |
|---|---|
| `server/prisma/seed/training-scenario.json` | Add a `devices.scales` section: `scale-3kg` (precision, 3 000 000 mg, resolution 100 mg) and `scale-32kg` (floor, 32 000 000 mg, resolution 1 000 mg) |
| `server/src/shared/training-scenario/training-scenario.ts` | New: scenario types, file path, `readScenario`, validation (now also for scales) |
| `server/src/modules/dummy-orgatex/infrastructure/scenario-loader.ts` | Keeps `loadScenario` only; imports the shared reader |
| `server/src/shared/clock/clock.ts` | New: `Clock` interface, `CLOCK` token, system clock |
| `server/src/shared/clock/clock.module.ts` | New: global module |
| `server/src/shared/errors/domain-error.ts` | Add `SCALE_NOT_FOUND` 404, `SCALE_UNAVAILABLE` 503 |
| `server/src/shared/config/app-config.ts` | Add `SCALE_BASE_URL` (default `http://localhost:<PORT>/api`) and `SCALE_TIMEOUT_MS` (default 1000) |
| `.env.example` | Document the two new variables |

**Dummy Scale** (`server/src/modules/dummy-devices/`)

| File | Change |
|---|---|
| `scales/simulated-scale.ts` | New: the weight model for one scale (pure, clock passed in) |
| `scales/dummy-scale.service.ts` | New: the two scales built from the scenario; list, status, read, tare, the four simulation actions, reset |
| `scales/dummy-scale.controller.ts` | New: `/api/scales…` |
| `scales/dummy-scale-sim.controller.ts` | New: `/api/_sim/scales/:scaleId/…`, tagged training-only |
| `scales/dto/scale.dto.ts` | New: scale, status and reading DTOs |
| `scales/dto/scale-sim.dto.ts` | New: dispense, overshoot, set-weight and remove request DTOs |
| `dummy-devices.module.ts` | New module; joins the training reset |

**Gateway** (`server/src/modules/scale-gateway/`)

| File | Change |
|---|---|
| `scale.gateway.ts` | New: port, types, `SCALE_GATEWAY` |
| `dummy-scale.adapter.ts` | New: HTTP adapter |
| `scale-gateway.module.ts` | New: binding |

**Wiring**

| File | Change |
|---|---|
| `server/src/app.module.ts` | Import `ClockModule`, `DummyDevicesModule`, `ScaleGatewayModule` |

**Tests**

| File | Change |
|---|---|
| `server/src/modules/dummy-devices/scales/simulated-scale.spec.ts` | New: model unit tests with a fake clock |
| `server/src/modules/scale-gateway/dummy-scale.adapter.spec.ts` | New: adapter unit tests |
| `server/test/dummy-scale.api.spec.ts` | New: Supertest for every scale and simulation endpoint, plus the p95 timing check |
| `server/test/scale-gateway.api.spec.ts` | New: the gateway over real HTTP |
| `server/test/architecture.spec.ts` | Extend: the `_sim` rule allows every `modules/dummy-*`; nothing imports `dummy-devices` except `app.module.ts`; the scale gateway doesn't import the dummy |
| `server/test/seed-scenario.spec.ts` | Extend: scale entries are validated |
| `server/test/test-app.ts` | Allow overriding `CLOCK` with a fake clock |

**Evidence and docs**

| File | Change |
|---|---|
| `evidence/STEP-16-scale-api.txt` | New: live curl run of every scale endpoint and simulation action |
| `evidence/STEP-17-dummy-data.json` | Refreshed copy of the scenario file |
| `README.md` | Add the scale training controls |

No client files change.

### 3. Which requirements and stories are being implemented?

| Story / AC | Delivered by |
|---|---|
| **001** AC1: `GET /api/scales` lists both scales with class, capacity, resolution | Seed + list endpoint |
| **001** AC2: 94.2 g net → `{ scaleId, weightMg: 94200, isStable, timestamp }` | Weight endpoint |
| **001** AC3: tare → 200, next net reading 0 mg | Tare endpoint |
| **001** AC4: the two scales are independent | One model per scale; tested |
| **001** AC5: p95 well under 100 ms at ~10 Hz | Computed-on-read model; a timed Supertest check |
| **001** AC6: WeighingMS reads through `ScaleGateway` → `DummyScaleAdapter` over HTTP | Gateway module |
| **001** edges: negative net reported as is; over capacity flagged | Model |
| **002** AC1: dispense rises fast, eases, settles at 94.2 g, stable | Movement rule + `dispense` |
| **002** AC2: overshoot settles at target + 4.8 × tol (96.4 g) | `overshoot` |
| **002** AC3: set-weight 93 400 / 93 500 / 94 000 / 94 500 / 94 600 read back exactly | `set-weight` |
| **002** AC4: remove 2 g from 96.4 g eases to 94.4 g | `remove` |
| **002** AC5: `isStable` false while moving, true once settled | Model |
| **002** edges: a new dispense retargets from the current weight; landing above capacity is limited and flagged | Model |
| Training-only rule (DB-6) | Architecture test |

### 4. Which APIs are involved?

| Method | Path | Kind | Result |
|---|---|---|---|
| GET | `/api/scales` | Training contract (WB-16) | 200 `{ items }` |
| GET | `/api/scales/:scaleId/status` | Training contract | 200 · 404 |
| GET | `/api/scales/:scaleId/weight` | Training contract | 200 reading · 404 |
| POST | `/api/scales/:scaleId/tare` | Training contract | 200 reading · 404 |
| POST | `/api/_sim/scales/:scaleId/dispense` | Training-only | 200 reading · 400 · 404 |
| POST | `/api/_sim/scales/:scaleId/overshoot` | Training-only | 200 reading · 400 · 404 |
| POST | `/api/_sim/scales/:scaleId/set-weight` | Training-only | 200 reading · 400 · 404 |
| POST | `/api/_sim/scales/:scaleId/remove` | Training-only | 200 reading · 400 · 404 |
| POST | `/api/_sim/reset` | Training-only (existing) | Now reports `["orgatex", "scales"]` |

Simulation bodies accept integer mg only. `landingMg` and `weightMg` must be ≥ 0, `toleranceMg` > 0, and a `remove` amount > 0.

### 5. How will this be tested?

| Level | What |
|---|---|
| **Unit: weight model** (fake clock) | Dispense from 0 to 94 200 mg is monotone, takes big steps first and small ones later, settles exactly at 94 200 and stable; overshoot lands at 96 400; set-weight is exact and stable at once; remove eases 96 400 → 94 400 monotonically downwards; retarget mid-ramp continues from the current weight; tare sets net to 0 and later readings are net; negative net is reported; landing above capacity is limited and flagged; rounding to resolution; no overshoot unless requested. |
| **Supertest** (`/api/scales…`, `/api/_sim/scales…`) | List, status, weight and tare for both scales; independence; 404 `SCALE_NOT_FOUND` on every endpoint; the five boundary values read back exactly; dispense settles when the fake clock moves on; invalid simulation bodies → 400; reset returns both scales to 0; Swagger marks the simulation endpoints training-only; p95 of 100 sequential weight reads < 100 ms. |
| **Gateway over HTTP** | `SCALE_GATEWAY` resolves to `DummyScaleAdapter`; it reads the list, status and weight and tares through the real contract; 404 → `SCALE_NOT_FOUND`; an unreachable host → `SCALE_UNAVAILABLE`. |
| **Unit: adapter** | Stubbed fetch: URLs, POST tare, error mapping. |
| **Architecture** | The boundary rules above. |
| **Gate** | `npm run check` green. |

---

### Dependencies

- **Bolt 001:** config, error filter, Swagger.
- **Bolt 002:** the training reset registry, which the scales join.
- **No new npm packages.**

### Technical approach

- **Weight computed from time, not a timer.** Each scale stores the last computed state and the time it was computed. A read replays the 34 ms steps that have passed since then (at most a few hundred). There is no background work, it is exact under a fake clock, and a read is cheap enough for 10 Hz polling.
- **Movement rule shared by all actions.** Dispense, overshoot and remove only set a new target, so retargeting mid-ramp falls out naturally.
- **Separate HTTP adapter for scales.** Its error mapping differs from OrgaTEX's, so the finished OrgaTEX adapter stays untouched.

### Decisions to approve (raised by this plan)

1. **Scale data lives in the single scenario file,** as DB-2 requires. This means moving the scenario reader to `shared/training-scenario`, a small refactor of bolt 001 code.
2. **Resolutions:** `scale-3kg` 100 mg (0.1 g) and `scale-32kg` 1 000 mg (1 g), with readings rounded to the resolution. The requirements ask for a resolution but give no values. These match the prototype's display precision (one decimal place in grams; three decimal places in kilograms) and the story's 94.2 g reading.
3. **Simulation values are net weights,** that is, relative to the current tare. "Set-weight 93 400" then reads back 93 400 exactly, as the story requires.
4. **Reference weight for the 0.4% step:** the dummy doesn't know the recipe, so it uses the target net weight of the current movement. For a dispense this is the landing value, which lies within 0.4 × tolerance of the recipe target.
5. **New configuration:** `SCALE_BASE_URL` and `SCALE_TIMEOUT_MS` (default 1 000 ms). Bolt 004 tightens offline detection to ≤ 2 s.
6. **Tare is allowed while the weight is moving,** because stability doesn't gate anything in the training build (T-05).

### Out of scope (later bolts)

- Scale fault switch, offline/stale detection ≤ 2 s and the Dummy Scanner (bolt 004).
- Choosing the scale for a component, tolerance evaluation, and using tare in a weighing (bolts 007 and 010).
- The simulation panel UI (bolt 009). Noise or jitter (story 002, out of scope).

### Acceptance criteria (for this bolt)

- [ ] `GET /api/scales` lists `scale-3kg` and `scale-32kg` with class, capacity and resolution from the scenario file
- [ ] `GET /api/scales/scale-3kg/weight` returns `{ scaleId, weightMg, isStable, isOverCapacity, timestamp }` in integer mg; tare → next reading 0 mg; unknown scale → 404 `SCALE_NOT_FOUND`
- [ ] Set-weight 93 400 / 93 500 / 94 000 / 94 500 / 94 600 mg read back exactly; dispense settles at the landing value and becomes stable; overshoot lands at target + 4.8 × tol; remove eases down
- [ ] The model is deterministic under a fake clock; the two scales are independent
- [ ] `SCALE_GATEWAY` → `DummyScaleAdapter` over HTTP; failures → `SCALE_UNAVAILABLE`
- [ ] `/api/_sim/reset` also resets the scales; production code never calls `/api/_sim` (architecture test)
- [ ] p95 of weight reads < 100 ms locally
- [ ] Swagger documents every endpoint, with the simulation endpoints marked training-only
- [ ] `npm run check` green; server coverage ≥ 80%
