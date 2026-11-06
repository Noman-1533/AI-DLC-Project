---
stage: plan
bolt: 004-device-integration
created: 2026-11-06T10:05:24Z
---

## Implementation Plan: device-integration (bolt 004)

### Objective

Finish the input devices of the Dummy Integration Layer (Workbook Step 16):

- **scale fault switches**, and detection in the scale adapter that a scale is offline or its readings are stale, within 2 s (`SCALE_UNAVAILABLE`);
- the **Dummy Scanner**: status, training scan injection and a fault switch, behind `SCANNER_GATEWAY`.

These are training contracts and make no claim about the real scale indicators or scanner (A-05, A-10).

### Stories in scope

- **003-detect-scale-offline** (Must): FR-9, FR-20 AC1 (detection part), DB-6 scales, D-13, IR-13, NFR-1
- **004-scanner-status-and-scan-injection** (Must): DB-3 (server side), DB-6 scanner, IR-15, IR-18, A-10

---

### 1. What will change?

1. **Scale fault switch** (training-only, per scale)
   - `POST /api/_sim/scales/:scaleId/fault { offline?: boolean, stale?: boolean }` sets either or both switches. `GET /api/_sim/scales/:scaleId/fault` reads them.
   - **Offline:** for that scale, `weight` and `tare` answer `503 SCALE_UNAVAILABLE`. `status` still answers 200, with `{ online: false, isStable: false }`, so "status reports offline" (AC1). The list still shows the scale.
   - **Stale:** the scale keeps answering 200, but the reading is frozen: the same weight and the same `timestamp` from the moment the switch was turned on. This is how a stopped indicator looks, and it is what the adapter must catch (AC3).
   - **The weight model keeps running underneath.** The simulation controls still work during a fault, and nothing is lost: clearing the fault shows the current simulated weight (AC5).
   - Each scale has its own switches (AC4). The training reset clears all faults.
2. **Offline detection in the scale adapter** (story technical note: judged in the adapter, as a real indicator adapter would)
   - The adapter gets the injected `CLOCK`.
   - `readWeight`: a reading whose `timestamp` is more than **2 000 ms** older than now raises `SCALE_UNAVAILABLE` (reason `stale reading`). Exactly 2 000 ms is still fresh; 2 001 ms is offline.
   - A 503 from the dummy raises `SCALE_UNAVAILABLE` (already mapped in bolt 003). An invalid `timestamp` counts as a malformed reply.
   - `getStatus`: if the dummy reports `online: true`, the adapter also reads the weight and checks freshness. A stale scale is therefore reported `online: false`. A status reply of `online: false` is passed through.
   - The adapter keeps **no memory between calls**. Each poll reflects the current state, so a flapping scale (story edge case) is shown as it changes.
   - **Timing:** with the offline switch, the next poll fails (≤ 100 ms at 10 Hz). With the stale switch, detection comes 2 s after the freeze. Both are within ≤ 2 s of the poll that sees the problem (IR-13).
3. **Dummy Scanner** (in the existing `dummy-devices` module)
   - `GET /api/scanner/status` returns `{ online, lastScan }`. `lastScan` is `{ code, scannedAt }` or null (unit brief entity).
   - `POST /api/_sim/scanner/scan { code }` records the scan and returns `201 { code, scannedAt, delivery: "keyboard-wedge", keystrokes: "<code>\n" }`. While offline it answers `503 SCANNER_UNAVAILABLE` and records nothing.
   - `POST /api/_sim/scanner/fault { offline: boolean }` and `GET /api/_sim/scanner/fault`.
   - `GET /api/_sim/scanner/scans` lists the recorded scans, for evidence (story technical note).
   - The training reset sets the scanner online and clears the scans.
   - **Code rule:** a string of 1-64 characters with no spaces or control characters (see decision 3). An empty code gives `400 VALIDATION_FAILED` (story edge case).
4. **Scanner gateway:** `ScannerGateway` (`getStatus`), the `SCANNER_GATEWAY` token, and `DummyScannerAdapter` over HTTP, configured from `SCANNER_BASE_URL` and `SCANNER_TIMEOUT_MS`. Network errors, timeouts, 5xx and malformed bodies become `503 SCANNER_UNAVAILABLE`. Scanned codes never pass through the gateway: in a keyboard-wedge setup they arrive as keystrokes in the browser (system context B4).
5. **New error code:** `SCANNER_UNAVAILABLE` (503).

### 2. Which files will be created or modified?

**Shared**

| File | Change |
|---|---|
| `server/src/shared/errors/domain-error.ts` | Add `SCANNER_UNAVAILABLE` 503 |
| `server/src/shared/config/app-config.ts` | Add `SCANNER_BASE_URL` (default `http://localhost:<PORT>/api`) and `SCANNER_TIMEOUT_MS` (default 1000) |
| `.env.example` | Document the two new variables |
| `memory-bank/standards/api-conventions.md` | Add `SCANNER_UNAVAILABLE` to the 503 row (it lists only scale, printer and OrgaTEX) |

**Dummy devices** (`server/src/modules/dummy-devices/`)

| File | Change |
|---|---|
| `scales/scale-fault.ts` | New: per-scale fault switches and the frozen reading |
| `scales/dummy-scale.service.ts` | Apply the faults to status, weight and tare; fault read and set; reset clears them |
| `scales/dummy-scale-sim.controller.ts` | Add `GET`/`POST /api/_sim/scales/:scaleId/fault` |
| `scales/dto/scale-sim.dto.ts` | Add the fault request and response |
| `scanner/dummy-scanner.service.ts` | New: online flag, last scan, scan log, reset |
| `scanner/dummy-scanner.controller.ts` | New: `GET /api/scanner/status` |
| `scanner/dummy-scanner-sim.controller.ts` | New: scan, fault, scans; tagged training-only |
| `scanner/dto/scanner.dto.ts` | New: status, scan request, scan result, fault |
| `dummy-devices.module.ts` | Register the scanner; join the training reset as `scanner` |

**Gateways**

| File | Change |
|---|---|
| `server/src/modules/scale-gateway/dummy-scale.adapter.ts` | Inject `CLOCK`; stale check (> 2 000 ms); `getStatus` checks freshness |
| `server/src/modules/scanner-gateway/scanner.gateway.ts` | New: port, types, `SCANNER_GATEWAY` |
| `server/src/modules/scanner-gateway/dummy-scanner.adapter.ts` | New: HTTP adapter |
| `server/src/modules/scanner-gateway/scanner-gateway.module.ts` | New: binding |
| `server/src/app.module.ts` | Import `ScannerGatewayModule` |

**Tests**

| File | Change |
|---|---|
| `server/src/modules/scale-gateway/dummy-scale.adapter.spec.ts` | Extend: fake clock; 2 000 ms fresh, 2 001 ms stale; status of a stale or offline scale; invalid timestamp |
| `server/src/modules/scanner-gateway/dummy-scanner.adapter.spec.ts` | New: URLs and error mapping |
| `server/test/dummy-scale-fault.api.spec.ts` | New: Supertest for the scale faults |
| `server/test/dummy-scanner.api.spec.ts` | New: Supertest for the scanner |
| `server/test/scale-gateway.api.spec.ts` | Extend: offline and stale through the real gateway; recovery |
| `server/test/scanner-gateway.api.spec.ts` | New: the scanner gateway over real HTTP |
| `server/test/architecture.spec.ts` | Extend: the scanner gateway doesn't use the database |
| `server/test/dummy-orgatex-sim.api.spec.ts`, `dummy-scale.api.spec.ts` | Reset now also names `scanner` |

**Evidence and docs**

| File | Change |
|---|---|
| `evidence/STEP-16-device-faults.txt` | New: live run of the scale faults and every scanner endpoint |
| `README.md` | Add the scale fault, scanner controls and the new module |

No client files change (see decision 4).

### 3. Which requirements and stories are being implemented?

| Story / AC | Delivered by |
|---|---|
| **003** AC1: fault `{offline: true}` → that scale's endpoints 503 `SCALE_UNAVAILABLE`; status reports offline | Scale fault switch |
| **003** AC2: through `ScaleGateway` → `SCALE_UNAVAILABLE`, offline within ≤ 2 s | Adapter error mapping and status |
| **003** AC3: readings stale > 2 s → offline | Stale switch + adapter freshness check |
| **003** AC4: scale-3kg offline, scale-32kg unaffected | Per-scale switches |
| **003** AC5: fault cleared → online, previous simulated weight intact | Model keeps running; fault only hides it |
| **003** edge: flapping, each change reflected | Stateless adapter |
| **004** AC1: status through `ScannerGateway` reports online | Scanner gateway |
| **004** AC2: scan → UI receives code + Enter | **Server side here** (recorded, returned as wedge keystrokes); the browser delivery is bolts 008-009 (decision 4) |
| **004** AC3: fault → status offline; scans refused 503 `SCANNER_UNAVAILABLE` | Scanner fault switch |
| **004** AC4: fault cleared → online | Scanner fault switch |
| **004** edge: empty code → 400 | Scan validation |
| Training-only rule (DB-6) | Architecture test |

### 4. Which APIs are involved?

| Method | Path | Kind | Result |
|---|---|---|---|
| GET | `/api/scales/:scaleId/status` | Training contract (changed) | 200 `{ online: false }` while offline |
| GET | `/api/scales/:scaleId/weight` | Training contract (changed) | 503 while offline; frozen while stale |
| POST | `/api/scales/:scaleId/tare` | Training contract (changed) | 503 while offline |
| GET / POST | `/api/_sim/scales/:scaleId/fault` | Training-only | 200 `{ scaleId, offline, stale }` · 400 · 404 |
| GET | `/api/scanner/status` | Training contract | 200 `{ online, lastScan }` |
| POST | `/api/_sim/scanner/scan` | Training-only | 201 · 400 · 503 `SCANNER_UNAVAILABLE` |
| GET / POST | `/api/_sim/scanner/fault` | Training-only | 200 `{ offline }` · 400 |
| GET | `/api/_sim/scanner/scans` | Training-only | 200 `{ items }` |
| POST | `/api/_sim/reset` | Training-only (existing) | Now reports `["orgatex", "scales", "scanner"]` |

Behaviour while stale with a tare: the tare is applied to the live model, but the frozen reading stays until the stale switch is cleared, just like an indicator that has stopped reporting.

### 5. How will this be tested?

| Level | What |
|---|---|
| **Unit: scale adapter** (fake clock, stubbed fetch) | Reading at age 2 000 ms → returned; 2 001 ms → `SCALE_UNAVAILABLE` "stale reading"; status online + fresh → online; online + stale → offline; offline passed through; 503 → `SCALE_UNAVAILABLE`; invalid timestamp → malformed |
| **Supertest: scale faults** | Offline on scale-3kg: weight and tare 503, status `online: false`, scale-32kg unaffected; stale: weight and timestamp frozen while the clock moves on; simulation controls still work during a fault; clearing restores the current simulated weight; flapping on/off reflected each time; invalid fault bodies → 400; unknown scale → 404; reset clears faults |
| **Gateway over HTTP: scales** | Offline → `SCALE_UNAVAILABLE` and status offline; stale → `SCALE_UNAVAILABLE` after > 2 s of the fake clock; restore → online with the weight intact |
| **Supertest: scanner** | Status online with no last scan; scan → 201 with keystrokes `code\n`, status shows `lastScan`, scans list grows; empty, too long, spaced or non-string code → 400; fault → status offline, scan 503 and not recorded; restore → online; reset clears; Swagger tags |
| **Gateway over HTTP: scanner** | `SCANNER_GATEWAY` → `DummyScannerAdapter`; online, then offline after the fault; unreachable host → `SCANNER_UNAVAILABLE` |
| **Unit: scanner adapter** | Stubbed fetch: URL and error mapping |
| **Architecture** | The boundary rules above |
| **Gate** | `npm run check` green |

---

### Dependencies

- **Bolt 003:** the scales, weight model, clock and scale gateway.
- **Bolt 002:** the training reset registry.
- **No new npm packages.**

### Technical approach

- **A fault is a view, not a state change.** The switches sit in front of the weight model, so the model never loses its weight and recovery is exact.
- **Freshness is judged by the reading's own timestamp** against the injected clock. The dummy and WeighingMS run in one process, so they share one clock. A real adapter would use the indicator's last-update time in the same way.
- **The scanner reuses the existing patterns:** a fault flag like the OrgaTEX one, and an HTTP adapter like the scale one.

### Decisions to approve (raised by this plan)

1. **Two scale fault switches, `offline` and `stale`.** The story names `{"offline": true}`. Stale readings (AC3) need a way to happen, and the unit brief says "fault switch (offline/stale)", so `stale` is the second switch.
2. **While offline, `status` answers 200 `{ online: false }`, and `weight` and `tare` answer 503.** This is my reading of AC1, which asks for both a 503 and a status that reports offline.
3. **Scan code rule: 1-64 characters, no spaces or control characters.** The requirements only say an empty code is invalid. A code is followed by Enter as a wedge scan, so it can't contain a line break, and all seed codes (`B-24187`, `DYE-4471`) fit easily.
4. **Story 004 AC2 is server-side in this bolt.** The browser part of AC2 ("the UI receives the code + Enter") and the client test named in the story need the wedge listener (bolt 008, story 006/002) and the simulation panel that types the keystrokes into the page (bolt 009, story 006/007). Here the server records the scan and returns the exact keystrokes (`code` + Enter); bolts 008-009 deliver and test them in the browser. Story 004 is marked complete with this bolt; its AC2 browser check is listed as carried by 006/002 and 006/007.
5. **`SCANNER_UNAVAILABLE` (503) is a new error code.** The story requires it, but FR-20 AC6 and the API conventions list only scale, printer and OrgaTEX. I'll add it to the API conventions file.
6. **New configuration:** `SCANNER_BASE_URL` and `SCANNER_TIMEOUT_MS` (default 1 000 ms), like the scale settings.

### Out of scope (later bolts)

- Showing the faults in the UI (status strip, "SCALE OFFLINE", Confirm disabled): bolts 008-009 and 010.
- The wedge listener and the simulation panel: bolts 008-009.
- The Dummy Printer and its fault: bolt 005.
- Reconnection back-off for real hardware, and serial-mode scanners (story out-of-scope lists).

### Acceptance criteria (for this bolt)

- [ ] Scale offline fault: that scale's weight and tare answer 503 `SCALE_UNAVAILABLE`, its status reports offline, the other scale is unaffected
- [ ] Through `SCALE_GATEWAY`: offline → `SCALE_UNAVAILABLE`; a reading older than 2 000 ms → `SCALE_UNAVAILABLE` (2 001 ms tested with a fake clock); status reports offline in both cases
- [ ] Clearing a fault: online again, current simulated weight intact; flapping reflected each time
- [ ] Scanner: status online/offline through `SCANNER_GATEWAY`; scan recorded and returned as code + Enter; offline scan → 503 `SCANNER_UNAVAILABLE`; empty code → 400
- [ ] `/api/_sim/reset` clears scale and scanner faults and the scan log; production code never calls `/api/_sim` (architecture test)
- [ ] Swagger documents every endpoint, with the simulation endpoints marked training-only
- [ ] `npm run check` green; server coverage ≥ 80%
