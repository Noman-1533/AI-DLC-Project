---
unit: 003-batch-recipe-management
intent: 001-assisted-weighing-station
phase: inception
status: complete
unit_type: backend
default_bolt_type: simple-construction-bolt
created: '2026-11-04T12:04:35Z'
updated: '2026-11-04T12:19:48Z'
---

# Unit Brief: Batch & Recipe Management

## Purpose

Own WeighingMS's **station view of the work**:
- which OrgaTEX batches station STN-01 may weigh;
- what each batch's recipe looks like to the station;
- the materials that WeighingMS itself owns (the container and tare master).

This unit is the boundary between "what OrgaTEX says" and "what the station may do".

## Scope

### In Scope
- **Station batch queue:** batches for STN-01 through `ORGATEX_GATEWAY`, mapped to station view models, with selectability flags:
  - RELEASED → selectable;
  - WEIGHING → resumable;
  - QUEUED / WEIGHED / CANCELLED → not selectable.
- **Batch selection:** `409 BATCH_NOT_RELEASED` for non-selectable batches; on success, sets the status → WEIGHING through the gateway and hands over to 004.
- **Recipe loading** into a station recipe model: seq, dyestuff name/code/colour, `targetMg`, `toleranceMg`, `uom`, lot, assigned container. Loads in ≤ 3 s (NFR-2).
- **Dyestuff lot:** taken from OrgaTEX lot data and exposed per component (D-10).
- **Container + tare master** (WeighingMS-owned, `weighingms` schema): C-09, C-11, C-12 (214 g) and D-03, D-05 (1.850 kg). Container assignment per component comes from the seed (D-10, Q28–Q29 still open with FCI).
- **Station configuration:** station id, ticket header source values, configurable without code change (NFR-15).
- `ORGATEX_UNAVAILABLE` on read → a defined error the UI can show with Retry.

### Out of Scope
- The weighing itself (004).
- The OrgaTEX stand-in and its data (001).

---

## Assigned Requirements

| FR | Requirement | Priority |
|----|-------------|----------|
| FR-1 | Batch queue | Must |
| FR-2 | Batch selection (RELEASED only; → WEIGHING) | Must |
| FR-3 | Recipe loading | Must |
| FR-5 | Dyestuff lot | Must |
| FR-6 | Container | Must |

Also seeds the WeighingMS-side master data from the DB-2 scenario file (containers, station).

---

## Domain Concepts

### Key Entities
| Entity | Description | Attributes |
|--------|-------------|------------|
| StationBatch | Queue entry as the station sees it | batchId, order, machine, fabric, shade, status, componentCount, isSelectable, isResumable |
| StationRecipe / RecipeLine | Recipe for weighing | seq, dyestuffCode, name, colour, targetMg, toleranceMg, uom, lotNo, containerId |
| Container | WeighingMS master | containerId, tareMg, class |
| StationConfig | Configuration | stationId, ticketHeader, … |

### Key Operations
| Operation | Description | Inputs | Outputs |
|-----------|-------------|--------|---------|
| getQueue | Station queue | stationId | `{ items: StationBatch[] }` |
| selectBatch | Validate + set WEIGHING | batchId | StationBatch; 409/404/503 |
| getStationRecipe | Recipe + lots + containers | batchId | `{ items: RecipeLine[] }` |
| listContainers | Master | — | `{ items: Container[] }` |

---

## Story Summary

| Metric | Count |
|--------|-------|
| Total Stories | 3 |
| Must Have | 3 |
| Should Have | 0 |
| Could Have | 0 |

### Stories

| Story ID | Goal | Priority | Status |
|----------|------|----------|--------|
| 001-view-station-batch-queue | to see the batch queue for my station, with each batch's status and whether I can start it | Must | Planned |
| 002-select-released-batch | to select a released batch by touching it or scanning its barcode, and be refused if it is not released | Must | Planned |
| 003-load-recipe-with-lot-and-container | the selected batch's recipe loaded with every component's target, tolerance, lot and container | Must | Planned |

---

## Dependencies

### Depends On
| Unit | Reason |
|------|--------|
| 001-orgatex-integration | All batch, recipe and lot data comes through `ORGATEX_GATEWAY` |

### Depended By
| Unit | Reason |
|------|--------|
| 004-weighing-session | Starts a session from a selected batch + station recipe |
| 006-weighing-station-ui | Queue view, recipe/header data |

### External Dependencies
| System | Purpose | Risk |
|--------|---------|------|
| OrgaTEX (via 001) | Source of truth | High (A-01); isolated by the gateway |

---

## Technical Context

### Suggested Technology
NestJS module `batches` with application service + Prisma repository for containers/config; unit tests with a mocked `OrgatexGateway`.

### Integration Points
| Integration | Type | Protocol |
|-------------|------|----------|
| 003 → 001 | Gateway | `OrgatexGateway` (HTTP under the hood) |
| 006 → 003 | API | WeighingMS station REST API (paths fixed in Construction, no collision with the dummy paths) |

### Data Storage
| Data | Type | Volume | Retention |
|------|------|--------|-----------|
| Containers, station config | PostgreSQL, schema `weighingms` | < 20 rows | Permanent (seeded) |

---

## Constraints

- Read-only towards OrgaTEX except the WEIGHING status (C-01, C-02).
- No caching that could show a stale status after selection.

---

## Success Criteria

### Functional
- [ ] The queue shows B-24187, B-24188 (selectable) and B-24190, B-24191 (blocked).
- [ ] Selecting B-24190 → `409 BATCH_NOT_RELEASED`.
- [ ] The B-24187 recipe returns the 5 scenario lines with lots and containers (C-09 … D-05).

### Non-Functional
- [ ] The recipe loads in ≤ 3 s (NFR-2).

### Quality
- [ ] Unit + Supertest; ≥ 80%.

---

## Bolt Suggestions

| Bolt | Type | Stories | Objective |
|------|------|---------|-----------|
| bolt-batches-1 | Simple | queue + selection + recipe + containers | Station batch/recipe API and container master |
