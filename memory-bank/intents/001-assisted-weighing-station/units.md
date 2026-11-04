---
intent: 001-assisted-weighing-station
phase: inception
status: units-decomposed
updated: 2026-11-04T12:19:48Z
---

# Assisted Dyestuff Weighing Station (WeighingMS) - Unit Decomposition

> **Inputs:** requirements.md (Checkpoint 2), system-context.md (approved, SC-1), ui-analysis.md, `project_type: full-stack-web`. The catalog specifies domain-driven backend units and one feature-based frontend unit.
> **Rule applied:** Units are **capabilities**, not screens. The prototype's three views (queue, weigh, done) are *not* the decomposition. They are all realised by one frontend unit on top of capability units.

## Units Overview

This intent decomposes into **6 units**: 5 backend capability units and 1 frontend unit.

| # | Unit | Kind | Responsibility (one line) | Assigned FRs | Bolt type | Size |
|---|---|---|---|---|---|---|
| 001 | `001-orgatex-integration` | backend: integration | Training substitute for OrgaTEX (Dummy OrgaTEX API + `orgatex` schema + seed) and the `ORGATEX_GATEWAY` that WeighingMS uses to reach it | FR-17 | Simple | M |
| 002 | `002-device-integration` | backend: integration | Training substitutes for the scales and scanner (Dummy Scale API, Dummy Scanner status, `/api/_sim` weight controls) and the `SCALE_GATEWAY` / `SCANNER_GATEWAY` | FR-9 | Simple | M |
| 003 | `003-batch-recipe-management` | backend: domain (supporting) | WeighingMS's station view of work: which batches can be weighed, recipe loading, lots, the container and tare master | FR-1, FR-2, FR-3, FR-5, FR-6 | Simple | M |
| 004 | `004-weighing-session` | backend: **core domain** | The weighing station's brain: session lifecycle, scale selection, target and remaining, tolerance, confirmation, overshoot, override, progression, completion, write-back orchestration, traceability | FR-4, FR-7, FR-8, FR-10, FR-11, FR-12, FR-13, FR-14, FR-15, FR-16, FR-19, FR-21 | **DDD** | XL |
| 005 | `005-ticket-printing` | backend: integration + composition | Ticket composition from confirmed records (content, Code 128 of the batch id), Dummy Printer API, `PRINTER_GATEWAY` | FR-18 | Simple | S |
| 006 | `006-weighing-station-ui` | frontend | The operator HMI reproducing the prototype (queue, weigh, done, status strip), the keyboard-wedge scanner listener, F-keys, the training simulation panel | FR-20 (plus the UI of all user-facing FRs) | Simple | L |

**Not a unit, by design:** the *platform foundation* (npm workspaces, NestJS bootstrap, Prisma + Docker Postgres, `DomainError` + exception filter, logger, config, Swagger, lint and test tooling). It has no business capability of its own, so it is delivered as the **first Bolt**, attached to the first unit that needs it. This is decided in the Step 12 Bolt Plan.

---

## Requirement-to-Unit Mapping

Each FR has **exactly one owning unit**, the one that owns its rule or contract. "UI in 006" means the frontend unit renders it; the frontend does not own the rule.

| FR | Requirement | Owning unit | Also touches |
|---|---|---|---|
| FR-1 | Batch queue | 003 | 001 (source), UI in 006 |
| FR-2 | Batch selection (RELEASED only; → WEIGHING) | 003 | 001 (status), UI in 006 |
| FR-3 | Recipe loading | 003 | 001 (source), UI in 006 |
| FR-4 | Component identification (scan verification) | 004 | 002 (scanner status), 006 (wedge listener) |
| FR-5 | Dyestuff lot | 003 | 001 (lot data) |
| FR-6 | Container | 003 | UI in 006 |
| FR-7 | Tare / re-tare (D-06) | 004 | 002 (tare command) |
| FR-8 | Scale selection (≤ 2,000 g → 3 kg, else 32 kg) | 004 | 002 (scale list) |
| FR-9 | Live weight (≥ 10 Hz, stable flag, offline ≤ 2 s) | 002 | UI in 006 |
| FR-10 | Target quantity | 004 | UI in 006 |
| FR-11 | Remaining quantity | 004 | UI in 006 |
| FR-12 | Tolerance (inclusive, per-component absolute) | 004 | UI in 006 (zones) |
| FR-13 | Confirmation (server re-validates; immutable record) | 004 | UI in 006 |
| FR-14 | Overshoot (surplus, blocking; rule in WB-24) | 004 | UI in 006 |
| FR-15 | Component progression (strict sequence, quit) | 004 | UI in 006 (rail) |
| FR-16 | Batch completion | 004 | UI in 006 (done view) |
| FR-17 | OrgaTEX write-back (contract, idempotency, storage) | 001 | 004 orchestrates the call + PENDING/Retry |
| FR-18 | Ticket generation | 005 | 004 (records), UI in 006 |
| FR-19 | Operator traceability | 004 | — |
| FR-20 | Device & integration failure (status strip + defined failure states) | 006 | 001, 002, 005 each expose status + fault injection; 004 blocks confirmation |
| FR-21 | Supervisor override (PIN + reason) | 004 | UI in 006 |

**Coverage:** 21 / 21 FRs assigned. No FR is unassigned or double-owned.

### Training-only dummy behaviour (Part 7)

| DB | Behaviour | Unit |
|---|---|---|
| DB-1 | Dummy OrgaTEX API | 001 |
| DB-2 | Seed scenario (one JSON file) | 001 owns the seed loader and `orgatex` data; 003 seeds containers/operators from the same file; 002 seeds scales |
| DB-3 | Dummy Scanner | 002 (status, injected scans) + 006 (keyboard-wedge listener) |
| DB-4 | Dummy Scale API + `/api/_sim` weight controls | 002 |
| DB-5 | Dummy Printer API | 005 |
| DB-6 | Fault injection | Each dummy owns its own fault switch (001, 002, 005) |
| DB-7 | Simulation panel in the UI | 006 |

### NFR allocation

| NFR | Unit(s) |
|---|---|
| NFR-1 live weight ≤ 200 ms | 002 (endpoint), 006 (polling + render) |
| NFR-2 recipe ≤ 3 s | 003 |
| NFR-3 durable confirmation · NFR-4 resumable session · NFR-7 immutable records | 004 |
| NFR-5 idempotent write-back | 001 (dummy dedupe) + 004 (stable key) |
| NFR-6 integer mg | all backend units; 006 converts only for display |
| NFR-8, 9, 10, 11, 16 (keys, legibility, fidelity, F-keys, externalised text) | 006 |
| NFR-12, 13 (PIN) | 004 |
| NFR-14 swappable adapters | 001, 002, 005 |
| NFR-15 configuration | 003 (station, containers), 004 (threshold), 005 (ticket header) |
| NFR-17 coverage | 004 (100% domain branches), all server units ≥ 80% |
| NFR-18 E2E | 006 (Playwright across all units) |

---

## Unit Details

### Unit 001: orgatex-integration

- **Responsibility:** Stand in for OrgaTEX during training. Give WeighingMS exactly one way to reach it.
- **Included capabilities:**
  - Dummy OrgaTEX API: `GET /api/batches`, `GET /api/batches/:batchId`, `GET /api/batches/:batchId/recipe`, and `POST /api/batches/:batchId/consumption` with an `Idempotency-Key`.
  - `orgatex` schema.
  - JSON seed of batches, recipes, dyestuffs and lots.
  - Batch status transitions in the dummy (→ WEIGHING, → WEIGHED; U-06).
  - Fault switch.
  - `OrgatexGateway` interface + `DummyOrgatexAdapter`, which calls over HTTP (SC-1).
- **Dependencies:** none (foundation only).
- **Why a separate unit:**
  - It is a *different system*, with its own data (`orgatex` schema) and its own contract.
  - Swapping in the real OrgaTEX must touch only this unit (NFR-14, IR-07).
  - Keeping it apart stops WeighingMS rules from leaking into the stand-in, and stand-in shortcuts from leaking into WeighingMS.
- **Bolt type:** **Simple.** Contract endpoints, persistence and adapter, with no rich domain. The idempotency rule is small and well specified.

### Unit 002: device-integration

- **Responsibility:** Stand in for the station's **input devices**, the two scales and the scanner. Expose them through gateways.
- **Included capabilities:**
  - Dummy Scale API: `GET /api/scales`, `/:scaleId/status`, `/:scaleId/weight`, `POST /:scaleId/tare`.
  - Simulated weight model: dispense ramp, overshoot, set exact weight, remove material, under `/api/_sim/...`.
  - Stable flag.
  - Offline/stale detection ≤ 2 s.
  - Dummy Scanner status + scan injection.
  - `ScaleGateway` / `ScannerGateway` + dummy adapters.
  - Fault switches per device.
- **Dependencies:** none (foundation only).
- **Why a separate unit:**
  - Devices have a different change driver (hardware protocol, A-05, A-10) from OrgaTEX (MES interface, A-01).
  - Devices also have a different behaviour profile: a 10 Hz stream with a simulation state machine, versus request/response.
  - Scales and scanner share the same pattern: station input device, status, fault, and "keyboard/indicator" protocols that are unknown.
  - They are grouped together to avoid a trivial scanner-only unit.
- **Bolt type:** **Simple.** The simulation model is deterministic and testable without DDD stages.

### Unit 003: batch-recipe-management

- **Responsibility:** WeighingMS's *own* view of the work available at station STN-01, and the materials used to do it.
- **Included capabilities:**
  - Station batch queue: maps OrgaTEX data; RELEASED is selectable and QUEUED is blocked (`409 BATCH_NOT_RELEASED`); WEIGHING is resumable.
  - Batch selection, which triggers the status → WEIGHING through the gateway.
  - Recipe loading into a station recipe model (sequence, dyestuff, code, colour, `targetMg`, `toleranceMg`, `uom`, lot).
  - Container + tare master (C-09/11/12 at 214 g, D-03/05 at 1.850 kg).
  - Station configuration.
- **Dependencies:** **001** (reads through `ORGATEX_GATEWAY`).
- **Why a separate unit:**
  - It is the boundary between "what OrgaTEX says" and "what the station may weigh".
  - Its rules (selectability, status model D-04) and its master data (containers) belong to WeighingMS, not to the stand-in.
  - Recipe & Material Management is merged into Batch Management because a recipe has no lifecycle apart from its batch. The only "material" WeighingMS owns is the container/tare master, too small to stand alone.
- **Bolt type:** **Simple.** Mostly mapping, rules on one status field and a small master table.

### Unit 004: weighing-session

- **Responsibility:** The **Weighing Station as a domain**, not a screen. It owns everything that happens from "batch started" to "batch complete and written back".
- **Included capabilities:**
  - Weighing session aggregate: current component, strict sequence (D-03), quit/abandon log (D-07), resume (NFR-4).
  - Scale selection rule (D-01, configurable threshold).
  - Target and remaining.
  - Tolerance evaluation and zones under/near/ok/over (D-02, D-05).
  - Re-tare (D-06).
  - Component identity verification (D-09).
  - Confirmation, with server re-validation and immutable record + snapshots (NFR-7).
  - Overshoot detection, surplus calculation and blocking (FR-14; resolution rule in WB-24).
  - Supervisor override: PIN + reason, result OVERRIDDEN (D-08, NFR-12/13).
  - Batch completion (`409 BATCH_INCOMPLETE`).
  - Write-back orchestration: stable `Idempotency-Key`, PENDING/CONFIRMED, Retry (D-13).
  - Operator traceability and audit.
  - Station status aggregation for the strip.
- **Dependencies:** **002** (weight, tare, scanner status), **003** (batch + recipe + container), **001** (write-back through `ORGATEX_GATEWAY`).
- **Why a separate unit:**
  - This is the core domain, with the highest rule density and the mandatory tests: the 93.4/93.5/94.0/94.5/94.6 boundaries, scale switching, five-component progression, overshoot, override.
  - It needs 100% branch coverage (NFR-17).
  - It must be independent of any device or MES technology.
  - Grouping it as one aggregate keeps the invariants ("only one active component", "confirm only in band or with override", "complete only when all are confirmed") in one consistency boundary.
- **Bolt type:** **DDD** (Model → Design → ADR → Implement → Test). It is likely split across several DDD bolts (session and tolerance core, then confirmation/overshoot/override, then completion/write-back) in Step 12.

### Unit 005: ticket-printing

- **Responsibility:** Turn a completed batch into a ticket and deliver it to the printer.
- **Included capabilities:**
  - Ticket composition from confirmed records: batch, order, machine, shade, component lines, operator, times, configurable header (NFR-15), Code 128 barcode of the batch id (T-06).
  - Dummy Printer API (`POST /api/tickets` → `201` + preview).
  - Printer status + fault switch.
  - `PrinterGateway` + `DummyPrinterAdapter`.
  - Ticket Retry (D-13).
  - Reprint (Could).
- **Dependencies:** **004** (completed session and its records).
- **Why a separate unit:**
  - The Workbook names Ticket & Printing as a capability.
  - It has its own external device (A-04) and its own content and layout concerns, configurable without code change (IR-16).
  - A printer failure must never affect batch completion (failure boundary).
- **Bolt type:** **Simple.**

### Unit 006: weighing-station-ui

- **Responsibility:** The operator-facing HMI that **reproduces the supplied prototype** (NFR-10, WB-28) and renders the state that the backend units own.
- **Included capabilities:**
  - Queue, weigh and done views.
  - Persistent top bar.
  - Status strip, with all failure states (FR-20, D-13).
  - Live readout + bar + zone colours.
  - Component rail.
  - Surplus panel.
  - Override dialog.
  - Ticket preview.
  - F-key bindings.
  - Externalised English strings.
  - Typed API client (`client/src/api/`, the only `fetch`).
  - Live weight polling hook.
  - Keyboard-wedge scanner listener.
  - Training simulation panel calling `/api/_sim` (DB-7), visually separate and hideable.
  - Playwright E2E suite.
- **Dependencies:** **all backend units** (001–005) through their APIs.
- **Why a separate unit:**
  - The catalog requires one frontend unit for full-stack-web.
  - The UI has a different technology, test toolchain and change driver: prototype fidelity, not business rules.
  - It owns **no business rule**. Every rule is re-validated on the server, so it can be built against stable API contracts.
- **Bolt type:** **Simple** (per catalog `default_bolt_type` for frontend).

---

## Unit Dependency Graph

```mermaid
flowchart LR
    U001["001 orgatex-integration<br/>(Dummy OrgaTEX + ORGATEX_GATEWAY)"]
    U002["002 device-integration<br/>(Dummy Scales/Scanner + gateways)"]
    U003["003 batch-recipe-management"]
    U004["004 weighing-session<br/>CORE DOMAIN · DDD"]
    U005["005 ticket-printing<br/>(+ Dummy Printer)"]
    U006["006 weighing-station-ui<br/>(frontend)"]

    U001 --> U003
    U003 --> U004
    U002 --> U004
    U001 -->|write-back| U004
    U004 --> U005
    U001 --> U006
    U002 --> U006
    U003 --> U006
    U004 --> U006
    U005 --> U006
```

```text
001 orgatex-integration ──┬──► 003 batch-recipe-management ──┐
                          │                                    ▼
                          └──────────── (write-back) ──► 004 weighing-session ──► 005 ticket-printing
002 device-integration ──────────────────────────────────────┘          │                 │
                                                                         ▼                 ▼
                                    all of 001–005 ───────────────► 006 weighing-station-ui
```

No cycles. Status aggregation in 004 *reads* status from 001, 002 and 005 through their gateways. That is gateway use, not a unit dependency on 005's domain.

## Execution Order (indicative, finalised in the Step 12 Bolt Plan)

1. Platform foundation bolt.
2. **001** and **002**, independent of each other (parallelisable).
3. **003**.
4. **004** (several DDD bolts).
5. **005**.
6. **006**. UI bolts can start against 001–003 once their contracts exist, and finish after 004–005.

## Independence check

| Unit | Separate team? | Clear interface? | Failure contained? | Testable alone? |
|---|---|---|---|---|
| 001 | Yes | WB-16 HTTP contract + `OrgatexGateway` | `ORGATEX_UNAVAILABLE` at gateway | Supertest against dummy |
| 002 | Yes | WB-16 HTTP contract + `ScaleGateway` / `ScannerGateway` | `SCALE_UNAVAILABLE` at gateway | Supertest + sim controls |
| 003 | Yes | Station batch/recipe API; mocks `OrgatexGateway` | OrgaTEX read failure → error + Retry | Jest with mocked gateway |
| 004 | Yes | Session API; mocks all gateways | Each gateway failure → defined state | Jest (pure domain, 100% branches) |
| 005 | Yes | Ticket API + `PrinterGateway` | `PRINTER_UNAVAILABLE`; batch stays complete | Jest + Supertest |
| 006 | Yes | Consumes the APIs only | Renders each failure state | Vitest/RTL with mocked API client; Playwright E2E |

> Deployability: this is a single local NestJS process (tech-stack), so units are **independently developable and testable modules**, not separately deployed services. That is acceptable for a local training app and is recorded here explicitly.
