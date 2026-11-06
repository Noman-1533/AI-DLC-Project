---
unit: 002-device-integration
intent: 001-assisted-weighing-station
phase: inception
status: complete
unit_type: backend
default_bolt_type: simple-construction-bolt
created: '2026-11-04T12:04:35Z'
updated: '2026-11-04T12:19:48Z'
---

# Unit Brief: Device Integration (Scales + Scanner)

## Purpose

Provide the **training substitutes for the station's input devices**: the 3 kg precision scale, the 32 kg floor scale and the barcode scanner. Expose them to WeighingMS through `SCALE_GATEWAY` and `SCANNER_GATEWAY`, so that the real indicators and scanner can later be connected by changing only the adapters (A-05, A-10, NFR-14).

## Scope

### In Scope
- Dummy Scale API (WB-16, DB-4):
  - `GET /api/scales`
  - `GET /api/scales/:scaleId/status`
  - `GET /api/scales/:scaleId/weight` (`weightMg`, `isStable`, `timestamp`)
  - `POST /api/scales/:scaleId/tare`
- Seeded scales `scale-3kg` (3 kg, precision) and `scale-32kg` (32 kg, floor), each with capacity and resolution.
- Simulated weight model per scale, under `/api/_sim/scales/:scaleId/...`:
  - *dispense*: ramps fast, then eases toward the landing value, mirroring the prototype;
  - *overshoot*;
  - *set exact weight* (boundary tests);
  - *remove material*;
  - stability flag while settling.
- Scale fault switch (offline/stale) and offline detection ≤ 2 s in the adapter (IR-13).
- Dummy Scanner: online/offline status, scan injection `/api/_sim/scanner/scan` (a code delivered to the UI as code + Enter, DB-3), and fault switch.
- `ScaleGateway` / `ScannerGateway` interfaces + `DummyScaleAdapter` / `DummyScannerAdapter` over HTTP (SC-1). Errors are mapped to `SCALE_UNAVAILABLE` / `SCANNER_UNAVAILABLE`.

### Out of Scope
- Which scale a component uses (004, FR-8).
- Whether a weight is acceptable (004).
- The keyboard-wedge listener in the browser (006).

---

## Assigned Requirements

| FR | Requirement | Priority |
|----|-------------|----------|
| FR-9 | Live weight: ≥ 10 Hz readable, stable flag, offline detected ≤ 2 s | Must |

Also delivers **DB-3** (server side), **DB-4** and **DB-6** (scale/scanner faults). It provides the tare command used by FR-7 and the scale list used by FR-8 (both owned by 004).

---

## Domain Concepts

### Key Entities
| Entity | Description | Attributes |
|--------|-------------|------------|
| Scale | Weighing device | scaleId, class (precision/floor), capacityMg, resolutionMg, online |
| WeightReading | One sample | scaleId, weightMg (net), isStable, timestamp |
| SimulatedScaleState | Training-only state | grossMg, tareMg, ramp target, mode |
| ScannerStatus | Scanner device | online, lastScan |

### Key Operations
| Operation | Description | Inputs | Outputs |
|-----------|-------------|--------|---------|
| listScales / getStatus | Device info | scaleId | Scale / status |
| readWeight | Current net reading | scaleId | WeightReading; 503 when offline |
| tare | Zero the scale | scaleId | 200 + reading |
| sim dispense / overshoot / setWeight / remove | Training only | landingMg / weightMg | 200 |
| setFault / restore; injectScan | Training only | device, code | 200 |

---

## Story Summary

| Metric | Count |
|--------|-------|
| Total Stories | 4 |
| Must Have | 4 |
| Should Have | 0 |
| Could Have | 0 |

### Stories

| Story ID | Goal | Priority | Status |
|----------|------|----------|--------|
| 001-read-live-weight-and-tare | to list the station's scales, read each scale's current net weight with a stable flag, and tare it | Must | Planned |
| 002-simulate-dispense-and-exact-weight | training controls that make a dummy scale dispense towards a landing value, overshoot, take an exact weight, or have material removed | Must | Planned |
| 003-detect-scale-offline | the station to know within 2 seconds when a scale stops reporting, and when it comes back | Must | Planned |
| 004-scanner-status-and-scan-injection | a Dummy Scanner whose status I can toggle and through which I can "scan" a code | Must | Planned |

---

## Dependencies

### Depends On
| Unit | Reason |
|------|--------|
| — | Platform foundation only |

### Depended By
| Unit | Reason |
|------|--------|
| 004-weighing-session | Weight, tare, scale list, scanner status |
| 006-weighing-station-ui | Live weight polling (through WeighingMS); simulation panel |

### External Dependencies
| System | Purpose | Risk |
|--------|---------|------|
| Real scale indicators | Future adapter target | **High**: protocol unknown (A-05) |
| Real barcode scanner | Future adapter target | Low: wedge or serial (A-10) |

---

## Technical Context

### Suggested Technology
NestJS module `dummy-devices` with in-memory state; a deterministic, time-based simulation (clock injected for tests); gateway providers in WeighingMS.

### Integration Points
| Integration | Type | Protocol |
|-------------|------|----------|
| WeighingMS → Dummy Scale / Scanner | API | REST/JSON over loopback HTTP (SC-1) |
| Trainer → `/api/_sim` | API | REST, training-only |

### Data Storage
| Data | Type | Volume | Retention |
|------|------|--------|-----------|
| Scale/scanner state | In-memory | 2 scales + 1 scanner | Process lifetime; reset |

---

## Constraints

- A reading is in integer mg. A negative or over-capacity value is reported as it is; the rule is in 004 (U-09).
- Production-path WeighingMS logic never calls `/api/_sim` (DB-6).
- The simulation must be deterministic under test (injected clock), so the boundary tests are exact.

---

## Success Criteria

### Functional
- [ ] `GET /api/scales/scale-3kg/weight` returns the simulated value; set-weight 94000 mg reads back exactly.
- [ ] Dispense ramps and settles with `isStable` true; overshoot lands above tolerance.
- [ ] Tare zeroes the net weight.
- [ ] Fault on → the gateway raises `SCALE_UNAVAILABLE` within ≤ 2 s; restore recovers.
- [ ] Scanner fault and scan injection work.

### Non-Functional
- [ ] The weight endpoint responds fast enough for 10 Hz polling within the 200 ms budget (NFR-1).

### Quality
- [ ] Unit tests on the simulation model; Supertest on every endpoint.

---

## Bolt Suggestions

| Bolt | Type | Stories | Objective |
|------|------|---------|-----------|
| bolt-devices-1 | Simple | scale API + simulation | Scale endpoints, weight model, tare, sim controls, gateway |
| bolt-devices-2 | Simple | faults + scanner | Offline detection, fault switches, scanner status/injection |
