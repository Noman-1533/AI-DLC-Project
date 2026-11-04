---
intent: 001-assisted-weighing-station
phase: inception
status: context-defined
updated: 2026-11-04T11:53:17Z
---

# Assisted Dyestuff Weighing Station (WeighingMS) - System Context

> **Sources:** requirements.md (approved, Checkpoint 2), ui-analysis.md, docs/brief.md §10 (IR-01–IR-18), memory-bank/standards/*.
> **How to read:** Every external party appears **twice**. The first is the **real conceptual system**, which this training project never touches. The second is the **training substitute** we actually build. The substitutes are **training contracts** (WB-16). They make **no claim** about the real interfaces (BRD A-01, A-02, A-04, A-05, A-10 remain unresolved).

---

## System Overview

WeighingMS is a **guided weighing station application** that sits between the **OrgaTEX MES** (the system of record for batches and recipes) and the **dyehouse operator** at the weighing station. It does not replace OrgaTEX.

1. It **reads** released batches and their recipes from OrgaTEX.
2. It guides the operator component by component on the correct scale, using live weight, target, remaining quantity and a tolerance band.
3. It **records** an immutable weighing record per component.
4. It **writes back** actual consumption to OrgaTEX.
5. It **prints** a batch ticket.

**What WeighingMS owns:**
- the weighing session and its progression state;
- weighing records, with target and tolerance snapshotted;
- override and audit events;
- the container and tare master;
- scale-selection configuration;
- station configuration, operators and supervisors (training-grade).

**What it does not own:**
- batches, recipes, dyestuffs, lots and tolerances (OrgaTEX);
- physical weight (the scales);
- scanned codes (the scanner);
- paper (the printer).

---

## Context Diagram — conceptual (the real world)

```mermaid
C4Context
    title System Context — WeighingMS (conceptual, production view)

    Person(operator, "Operator", "Dyehouse weighing operator, Shift A. Touchscreen and keys at the station")
    Person(supervisor, "Supervisor", "Authorises out-of-tolerance overrides with a PIN at the station")

    System(wms, "WeighingMS", "Guided weighing station application (the system being built)")

    System_Ext(orgatex, "OrgaTEX MES (SETEX)", "System of record: batches, recipes, dyestuffs, lots, tolerances")
    System_Ext(scale3, "Precision scale 3 kg", "Weight indicator: dyestuffs ≤ 2,000 g")
    System_Ext(scale32, "Floor scale 32 kg", "Weight indicator: auxiliaries > 2,000 g")
    System_Ext(scanner, "Barcode scanner", "Wireless, keyboard-wedge (A-10)")
    System_Ext(printer, "Ticket printer", "Batch ticket with barcode (A-04)")

    Rel(operator, wms, "Selects batch, weighs, confirms, re-tares, quits, prints")
    Rel(supervisor, wms, "Approves override (PIN + reason)")
    Rel(wms, orgatex, "Reads batches/recipes; posts consumption + status", "Interface unknown (A-01, A-02)")
    Rel(scale3, wms, "Weight stream ≥ 10 Hz, stable flag", "Unknown (A-05)")
    Rel(wms, scale3, "Tare")
    Rel(scale32, wms, "Weight stream ≥ 10 Hz, stable flag", "Unknown (A-05)")
    Rel(wms, scale32, "Tare")
    Rel(scanner, wms, "Scanned code + Enter", "Keyboard wedge")
    Rel(wms, printer, "Ticket content", "Unknown (A-04)")
```

## Context Diagram — training implementation (what we build)

```mermaid
flowchart LR
    subgraph People
        OP([Operator])
        SV([Supervisor])
        TR([Trainer / tester])
    end

    subgraph Station["Station browser (React SPA)"]
        HMI["Operator HMI<br/>queue · weigh · done"]
        SIM["Simulation panel<br/>(training-only, DB-7)"]
        WEDGE["Dummy Scanner<br/>keyboard-wedge emulation (DB-3)"]
    end

    subgraph Server["NestJS server — one local process"]
        subgraph WMS["WeighingMS (system under construction)"]
            API["WeighingMS station API"]
            CORE["Session · tolerance · scale selection<br/>records · override · ticket composition"]
            GW["Gateways (DI tokens)<br/>ORGATEX_GATEWAY · SCALE_GATEWAY<br/>SCANNER_GATEWAY · PRINTER_GATEWAY"]
            AD["Dummy*Adapter bindings<br/>(swap point, IR-07 / NFR-14)"]
        end
        subgraph DUM["Training substitutes"]
            DO["Dummy OrgaTEX API<br/>/api/batches…"]
            DS["Dummy Scale API<br/>/api/scales…"]
            DP["Dummy Printer API<br/>/api/tickets"]
            SIMAPI["/api/_sim/…<br/>dispense · overshoot · set-weight<br/>remove · faults · reset"]
        end
    end

    subgraph DB["PostgreSQL 16 (Docker)"]
        S1[("schema weighingms")]
        S2[("schema orgatex")]
    end

    OP --> HMI
    SV --> HMI
    TR --> SIM
    HMI --> API
    WEDGE --> HMI
    API --> CORE --> GW --> AD
    AD -->|HTTP, training contract| DO
    AD -->|HTTP, training contract| DS
    AD -->|HTTP, training contract| DP
    CORE --> S1
    DO --> S2
    SIM --> SIMAPI
    SIMAPI -.->|drives| DS
    SIMAPI -.->|faults| DO
    SIMAPI -.->|faults| DP
    SIMAPI -.->|faults| WEDGE
```

---

## Actors

| Actor | Type | Description | Interacts via |
|---|---|---|---|
| **Operator** | Human, primary | Dyehouse weighing operator (seed: R. Karim · Shift A). May have limited computer literacy (C-05). Selects batch, weighs each component, confirms, re-tares, quits, prints the ticket, moves to the next batch. | Touchscreen HMI, F-keys (F1/F2/F4, F1/F3), scanner |
| **Supervisor** | Human, privileged | Authorises an out-of-tolerance override at the station with a PIN and a reason (FR-21, D-08). Never remote in this release. | Override dialog on the HMI |
| **Trainer / tester** | Human, **training-only** | Drives the dummies: simulated dispense, overshoot, exact weight, removing material, injecting faults, resetting the scenario. **This actor does not exist in production.** | Simulation panel (DB-7), `/api/_sim`, Playwright |
| Lab/QA, store | Human, indirect | Consumers of OrgaTEX consumption data and tickets. No direct WeighingMS UI in this release (reporting is deferred). | — |

---

## External Systems — real vs training substitute

| # | Real conceptual system | Role | Training substitute (built here) | Gateway token → binding | Real interface status |
|---|---|---|---|---|---|
| E1 | **OrgaTEX MES (SETEX)** | System of record for batches, recipes, dyestuffs, lots, tolerances; receives consumption | **Dummy OrgaTEX API**: NestJS module `dummy-orgatex`, owns schema `orgatex`, seeded from one JSON file (DB-1, DB-2) | `ORGATEX_GATEWAY` → `DummyOrgatexAdapter` | Unknown. The BRD's `/api/v1/...` is *illustrative* (A-01, A-02) |
| E2 | **Precision scale 3 kg** | Weight stream, stable flag, tare, for dyestuffs ≤ 2,000 g (D-01) | **Dummy Scale API**, `scale-3kg` (DB-4) | `SCALE_GATEWAY` → `DummyScaleAdapter` | Unknown protocol (A-05) |
| E3 | **Floor scale 32 kg** | Same, for components > 2,000 g | **Dummy Scale API**, `scale-32kg` (DB-4) | `SCALE_GATEWAY` → `DummyScaleAdapter` | Unknown protocol (A-05) |
| E4 | **Barcode scanner** | Batch and component identification (D-09, Should) | **Dummy Scanner**: keyboard-wedge emulation in the client; a training control injects a code + Enter (DB-3) | `SCANNER_GATEWAY` → `DummyScannerAdapter` (status only; codes arrive as keystrokes) | Wedge or serial (A-10) |
| E5 | **Ticket printer** | Prints the batch ticket with a Code 128 barcode (T-06) | **Dummy Printer API**: stores the ticket and returns rendered content for preview (DB-5) | `PRINTER_GATEWAY` → `DummyPrinterAdapter` | Unknown model and protocol (A-04) |
| — | 21-key terminal | Confirm and abandon keys (IR-17) | Physical keyboard F-keys (Could) | — | A-10 |

**Rule for every row:** replacing a dummy with a real integration changes **only** the adapter class and its DI provider binding (NFR-14, IR-07). No domain, application or UI code changes.

---

## Data Flows

### Inbound (into WeighingMS)

| From | Data | Format (training) | Validation / handling | Req |
|---|---|---|---|---|
| OrgaTEX → | Batch queue for STN-01: id, order, machine, fabric, weight, shade, status, released time, component count | `GET /api/batches` → `{ items: [...] }` JSON | Only `RELEASED` (and resumable `WEIGHING`) batches can be selected; `QUEUED` is shown but blocked (`409 BATCH_NOT_RELEASED`) | FR-1, FR-2, D-04 |
| OrgaTEX → | Batch header | `GET /api/batches/:batchId` | 404 on an unknown batch | FR-2 |
| OrgaTEX → | Recipe: sequence, dyestuff name, code, colour, `targetMg`, `uom`, `toleranceMg`, lot | `GET /api/batches/:batchId/recipe` | Integers in mg only; tolerance is per-component and absolute (D-02); target and tolerance are **snapshotted** on confirmation | FR-3, FR-5, FR-10, FR-12 |
| Scale → | Live net weight `weightMg`, stable flag, timestamp | `GET /api/scales/:scaleId/weight`, polled about every 100 ms | Stale > 2 s or error → scale treated as offline. Negative or over-capacity weight → shown, confirmation blocked (U-09 interim) | FR-9, NFR-1, IR-10, IR-13 |
| Scale → | Scale list (class, capacity, resolution); status online/offline | `GET /api/scales`, `GET /api/scales/:scaleId/status` | Drives scale selection (D-01) and the status strip | FR-8, FR-20 |
| Scanner → | Scanned code (batch id or dyestuff code) | Keystrokes + Enter (wedge) | Must match the expected batch or component; mismatch → identity error, no progression | FR-4, D-09 |
| Operator / Supervisor → | Commands: select, confirm, re-tare, quit, print, next; supervisor PIN + reason | HTTP to WeighingMS station API | Server re-validates tolerance; the PIN is checked server-side and **never logged or echoed** (NFR-13) | FR-13, FR-21 |
| WeighingMS master (own) | Containers + tare, operators, supervisors, scale threshold, station config | Seed + config | Configurable without code change (NFR-15) | FR-6, FR-7, D-10 |

### Outbound (out of WeighingMS)

| To | Data | Format (training) | Guarantee | Req |
|---|---|---|---|---|
| → OrgaTEX | Batch status → `WEIGHING` on selection | Through `ORGATEX_GATEWAY` (training mechanism, U-06) | Best effort; failure shown, weighing may continue | FR-2, IR-06 |
| → OrgaTEX | Consumption: one line per component (component, dyestuff code, lot, target, actual, unit, scale, result) + session, operator, completion time | `POST /api/batches/:batchId/consumption` with an `Idempotency-Key` → `200` | **Exactly-once effect**: a retry with the same key never double-posts (NFR-5, IR-08). Pending until acknowledged; batch → `WEIGHED` | FR-17 |
| → Scale | Tare / zero | `POST /api/scales/:scaleId/tare` | Acknowledged before weighing continues | FR-7 |
| → Printer | Ticket: batch, order, machine, shade, component lines, operator, times, Code 128 barcode of the batch id | `POST /api/tickets` → `201` + ticket id + rendered preview | Failure → error + Retry; the batch stays complete | FR-18 |
| → Operator | HMI state: zones under / near / ok / over, remaining, surplus, rail, strip, errors | React UI | ≤ 200 ms display lag (NFR-1) | FR-9–FR-16, FR-20 |
| → own store | Weighing records, override events, audit, session state | Prisma → schema `weighingms` | Durable, insert-only, immutable (NFR-3, NFR-7) | FR-13, FR-19 |

---

## Ownership

| Data / capability | Owner (system of record) | WeighingMS access | Stored where (training) |
|---|---|---|---|
| Batch, batch header, status | **OrgaTEX** | Read; write **status + consumption only** (C-01, C-02) | `orgatex` schema, written **only** by the Dummy OrgaTEX module |
| Recipe, components, targets, tolerances | **OrgaTEX** | Read-only; snapshotted into records | `orgatex` |
| Dyestuff master, lots | **OrgaTEX** | Read-only (D-10) | `orgatex` |
| Consumption received | **OrgaTEX** | Posted by WeighingMS | `orgatex` |
| Physical weight, stability | **Scale** | Read; tare command | In-memory state in the Dummy Scale |
| Scanned code | **Scanner** | Read (keystrokes) | Not stored |
| Printed ticket | **Printer** | Send | Dummy Printer stores tickets for preview |
| Weighing session, progression, quit log | **WeighingMS** | Read/write | `weighingms` |
| Weighing records (with snapshots), override events, audit | **WeighingMS** | Insert-only | `weighingms` |
| Container + tare master, scale config, threshold, station config | **WeighingMS** | Read/write (config) | `weighingms` + config |
| Operators, supervisors (training-grade auth) | **WeighingMS** (training) | Read; the PIN is hashed | `weighingms` |
| Simulation and fault state | **Training harness** | Never read by production-path WeighingMS logic | In-memory in the dummies |

**Hard rule:** WeighingMS code never reads or writes the `orgatex` schema directly. It reaches OrgaTEX data **only** through `ORGATEX_GATEWAY`, exactly as it would with the real system.

---

## Integration Boundaries

| Boundary | Between | Mechanism (training) | What may cross | What may NOT cross |
|---|---|---|---|---|
| **B1: UI ↔ WeighingMS** | React SPA ↔ WeighingMS station API | REST/JSON through `client/src/api/` (the only place that calls `fetch`) | Commands, view models, live weight reading | Business rules or scenario data hard-coded in UI components (Rule 5) |
| **B2: WeighingMS ↔ OrgaTEX** | `ORGATEX_GATEWAY` ↔ Dummy OrgaTEX API | Adapter calling the WB-16 HTTP contract | Batches, recipes, lots; status; consumption | Direct DB access; any write other than status or consumption |
| **B3: WeighingMS ↔ Scales** | `SCALE_GATEWAY` ↔ Dummy Scale API | Adapter calling the WB-16 HTTP contract | Weight, stable flag, status; tare | Simulation commands (those come only from B6) |
| **B4: WeighingMS ↔ Scanner** | Client keyboard listener / `SCANNER_GATEWAY` ↔ Dummy Scanner | Keystrokes (wedge); status via gateway | Code strings; online/offline | — |
| **B5: WeighingMS ↔ Printer** | `PRINTER_GATEWAY` ↔ Dummy Printer API | Adapter calling the WB-16 HTTP contract | Ticket content; status | — |
| **B6: Training harness ↔ Dummies** | Simulation panel / Playwright ↔ `/api/_sim/...` | REST, **training-only** | Dispense, overshoot, set-weight, remove, faults, reset | **Never** called by production-path WeighingMS logic (DB-6); removed or disabled outside training |
| **B7: WeighingMS ↔ its database** | Prisma ↔ schema `weighingms` | SQL via Prisma | Own entities | `orgatex` schema |

> **Proposed design point for your review (SC-1):** the dummy adapters reach the dummies **over their HTTP training contract**. The base URL is configurable and defaults to the same local server, rather than calling the dummy modules' services in-process. This makes B2, B3 and B5 *real* integration boundaries: the same calls, errors and latency a real adapter would face. Fault injection behaves realistically, and the `curl` evidence (WB-16/17) exercises the same contract that WeighingMS uses. The cost is a small loopback overhead, well within the 200 ms budget (NFR-1). Exact WeighingMS station API paths are defined in Construction. They will not collide with the dummy contract paths.

---

## Failure Boundaries

Each external dependency can fail on its own. A failure is **contained at its gateway**: it becomes a defined `DomainError` code and a defined UI state, and it is never silent (D-13, FR-20).

| Failure | Detected at | Error code / signal | WeighingMS behaviour | Data safety | Training trigger |
|---|---|---|---|---|---|
| **Scale 3 kg or 32 kg offline / stale** | `SCALE_GATEWAY` (no reading ≤ 2 s) | `SCALE_UNAVAILABLE` (503) | Readout "SCALE OFFLINE"; **Confirm disabled**; strip shows fault; the other scale is unaffected | Nothing recorded from a stale reading | `/api/_sim` scale fault |
| **Under tolerance** | Domain (tolerance rule) | Zone under / near; `OUT_OF_TOLERANCE` (422) on a forced confirm | Confirm disabled; remaining shown | Server re-validates; a client bypass is rejected | Set-weight 93.4 g |
| **Over tolerance (overshoot)** | Domain | Zone over; `OUT_OF_TOLERANCE` (422) | Surplus panel; normal confirm blocked; remove, re-tare, quit or override (FR-14, FR-21); resolution rule decided in WB-24 | Override recorded as `OVERRIDDEN` with supervisor and reason | Simulate overshoot / set-weight 94.6 g |
| **Scanner offline** | `SCANNER_GATEWAY` status | Strip: SCANNER fault | Touch selection still works | — | `/api/_sim` scanner fault |
| **Scan mismatch** | Domain (identity check) | Identity error | No progression; prompt to rescan | — | Inject a wrong code |
| **OrgaTEX unavailable: read** (queue/recipe) | `ORGATEX_GATEWAY` | `ORGATEX_UNAVAILABLE` (503) | Queue or recipe shows an error with Retry; no weighing can start | Nothing invented locally | `/api/_sim` OrgaTEX fault |
| **OrgaTEX unavailable: write-back** | `ORGATEX_GATEWAY` | `ORGATEX_UNAVAILABLE` (503) | Batch **complete locally**; "Written to OrgaTEX: **PENDING**"; idempotent **Retry** | Records already durable; retry uses the **same** `Idempotency-Key` → no double post | `/api/_sim` OrgaTEX fault during completion |
| **Printer unavailable** | `PRINTER_GATEWAY` | `PRINTER_UNAVAILABLE` (503) | Error + Retry; batch remains complete | Ticket can be regenerated from records | `/api/_sim` printer fault |
| **Incomplete batch** | Domain | `BATCH_INCOMPLETE` (409) | Completion, write-back and ticket blocked until all components are confirmed | — | Attempt completion early |
| **Batch not released** | Domain | `BATCH_NOT_RELEASED` (409) | QUEUED batch cannot be started | — | Select B-24190 |
| **WeighingMS server / browser restart** | — | — | Session resumable from the `weighingms` schema; position restored (NFR-4) | Confirmed records survive (NFR-3) | Restart the process |
| **Database unavailable** | Prisma | 500 / start-up failure | Station cannot operate; clear error | No partial records (transactional insert) | Stop the container |

**Out of boundary (deferred):** offline operation with deferred sync, calibration enforcement and remote supervisor view are not handled. An OrgaTEX outage yields only the safe behaviour above.

---

## High-Level Constraints

- Runs **locally**: one NestJS process serves `/api` and the built SPA; PostgreSQL 16 runs in Docker Compose (tech-stack, data-stack).
- Real OrgaTEX, scales, scanner and printer are **not connected** in this project; all access is through the Dummy APIs behind adapters.
- OrgaTEX remains the source of truth; WeighingMS writes only status and consumption (C-01, C-02).
- No connection to dispensing machinery (C-03).
- Reproduce the prototype's functional experience; do not copy its JavaScript (WB-20, WB-28).
- Training-only controls live under `/api/_sim` and in a visually separate panel (DB-6, DB-7).

## Key NFR Goals

- Live weight displayed within ≤ 200 ms (polling about 10 Hz); recipe loaded in ≤ 3 s (NFR-1, NFR-2).
- Integer-milligram arithmetic, inclusive tolerance band, server-side re-validation (NFR-6, FR-12, FR-13).
- Durable, immutable records; resumable session; idempotent write-back (NFR-3, NFR-4, NFR-5, NFR-7).
- Disconnection detected within 2 s; every failure has a visible, defined state (IR-13, FR-20).
- Swappable adapters: a dummy is replaced by one class and one binding (NFR-14).
- The PIN is never logged or returned (NFR-13).

---

## Open Points (carried, not invented)

| ID | Point | Status |
|---|---|---|
| SC-1 | Dummy adapters call the dummies over HTTP (loopback) rather than in-process | **Accepted 2026-11-04T12:04:35Z** |
| U-06 | Mechanism for setting the batch to WEIGHING in the training contract (WB-16 lists no status endpoint) | Open, settle in Construction (dummy-orgatex unit) |
| U-08 | Surplus measured above target or above tolerance max | Open, Step 24 |
| U-09 | Negative or over-capacity weight | Interim rule: show the value, block confirmation |
| A-01, A-02, A-04, A-05, A-10 | Real interface technologies | Unresolved (FCI); isolated by adapters |
