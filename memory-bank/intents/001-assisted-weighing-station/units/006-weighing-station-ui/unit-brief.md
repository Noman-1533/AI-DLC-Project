---
unit: 006-weighing-station-ui
intent: 001-assisted-weighing-station
phase: inception
status: ready
unit_type: frontend
default_bolt_type: simple-construction-bolt
created: 2026-11-04T12:04:35Z
updated: 2026-11-04T12:19:48Z
---

# Unit Brief: Weighing Station UI

## Purpose

The operator HMI that **reproduces the supplied prototype's functional experience** (`docs/customize-weighing-station.html`, ui-analysis.md) on top of the backend capability units. It owns presentation, interaction and the training simulation panel. It owns **no business rule**: every rule is decided and re-validated on the server.

## Scope

### In Scope
- **Persistent top bar:** station, operator, clock.
- **Status strip:** SCALE 3 kg, SCALE 32 kg, SCANNER, PRINTER, ORGATEX, each with every failure state (FR-20, D-13).
- **Queue view (V1):** the batch list with status chips; selectable and blocked rows; "scan or tap" prompt.
- **Weigh view (V2):**
  - header: component, code, lot, container, tare, scale;
  - 52 px live readout with the under / near / ok / over zone colours;
  - bar with tolerance markers (bar max ×4/3);
  - target / remaining / tolerance tiles;
  - component rail;
  - surplus panel;
  - action keys: OK · Confirm (F1), Re-tare (F2), Quit (F4), Override;
  - "SCALE OFFLINE" state.
- **Supervisor override dialog:** PIN + reason. The PIN field is masked and never stored client-side.
- **Done view (V3):** completion summary, total dispensed, "Written to OrgaTEX · CONFIRMED hh:mm:ss" or PENDING + Retry, ticket preview with barcode, Print ticket (F1), Next batch (F3).
- **Live weight polling hook** (~10 Hz, ≤ 200 ms lag, NFR-1).
- **Keyboard-wedge scanner listener** (DB-3).
- **F-key bindings** (NFR-11); keys ≥ 62 px (NFR-8).
- **Externalised English strings** (NFR-16).
- **Typed API client** `client/src/api/`, the only place that calls `fetch`; a typed `ApiError`; an error boundary.
- **Training simulation panel** (DB-7): dispense, overshoot, set weight, remove, faults, scan injection, reset. Visually separated from the HMI and hideable.
- **Playwright E2E:** the full B-24187 flow and the failure scenarios (NFR-18).

### Out of Scope
- Any tolerance, scale-selection, progression or completion rule.
- Scenario data in components (Workbook Rule 5).
- Copying the prototype's JavaScript (WB-20).

---

## Assigned Requirements

| FR | Requirement | Priority |
|----|-------------|----------|
| FR-20 | Device and integration failure (status strip + visible defined failure states) | Must |

**It also realises the UI of** FR-1–FR-19 and FR-21, which are owned by 001–005. It delivers DB-3 (browser listener) and DB-7.

---

## Domain Concepts

### Key Entities (view models only)
| Entity | Description | Attributes |
|--------|-------------|------------|
| QueueRowVM | Queue row | batch fields, isSelectable |
| WeighVM | Active component view | header, reading, zone, remaining, bar, surplus, canConfirm |
| DoneVM | Completion | lines, total, writeBack, ticket |
| StationStatusVM | Strip | per-device state |

### Key Operations
| Operation | Description | Inputs | Outputs |
|-----------|-------------|--------|---------|
| useLiveWeight | Poll reading + evaluation | scaleId | WeighVM updates |
| handleConfirm / handleRetare / handleQuit / handleOverride | Operator actions | — | API calls → new state |
| handleScan | Wedge input | code | verifyScan / select |
| sim controls | Training only | — | `/api/_sim` calls |

---

## Story Summary

Stories are created in Step 11.

---

## Dependencies

### Depends On
| Unit | Reason |
|------|--------|
| 001-orgatex-integration | Fault switch / reset in the simulation panel |
| 002-device-integration | Simulation controls (dispense, overshoot, set weight, scan) |
| 003-batch-recipe-management | Queue, selection, recipe header |
| 004-weighing-session | Weigh and done state, actions, status strip |
| 005-ticket-printing | Print and preview |

### Depended By
| Unit | Reason |
|------|--------|
| — | Top of the stack |

---

## Technical Context

### Suggested Technology
React 18 + Vite + TypeScript, feature folders `features/queue|weigh|done|status|simulation`; Vitest + RTL with a mocked API client; Playwright for E2E. CSS reproduces the prototype's always-dark HMI palette and dimensions.

### Integration Points
| Integration | Type | Protocol |
|-------------|------|----------|
| 006 → WeighingMS API | API | REST/JSON |
| 006 → `/api/_sim` | API | REST, simulation panel only |

### Data Storage
| Data | Type | Volume | Retention |
|------|------|--------|-----------|
| None persistent (optional `localStorage` for panel visibility) | — | — | — |

---

## Constraints

- Reproduce the prototype; do not redesign it. Deviations are recorded as DV-1…DV-10 for WB-28.
- The UI never decides the result of a rule. `canConfirm` comes from the server evaluation, and confirm is re-validated on the server.
- The UI never talks to the dummy OrgaTEX, Scale or Printer contract paths directly, except the training panel's `/api/_sim` calls (boundary B1/B6).

---

## Success Criteria

### Functional
- [ ] The full B-24187 flow runs end to end in Playwright: queue → 5 components → done → write-back CONFIRMED → ticket.
- [ ] Every D-13 failure state is visible and has the defined recovery.
- [ ] The UI passes the WB-28 prototype comparison.

### Non-Functional
- [ ] Display lag ≤ 200 ms (NFR-1); keys ≥ 62 px; readout ≈ 52 px.
- [ ] 100% of operator strings in the resource file.

### Quality
- [ ] RTL tests for each view's states; E2E green.

---

## Bolt Suggestions

| Bolt | Type | Stories | Objective |
|------|------|---------|-----------|
| bolt-ui-1 | Simple | shell + queue + status strip | App shell, API client, top bar, strip, queue |
| bolt-ui-2 | Simple | weigh view + live weight + sim panel | Readout, bar, zones, rail, actions, polling, simulation panel |
| bolt-ui-3 | Simple | overshoot/override + done + ticket | Surplus panel, override dialog, done view, write-back state, ticket |
| bolt-ui-4 | Simple | E2E + failure states | Playwright flow and failure scenarios |
