---
id: 003-load-recipe-with-lot-and-container
unit: 003-batch-recipe-management
intent: 001-assisted-weighing-station
status: complete
priority: must
created: '2026-11-04T12:21:39Z'
assigned_bolt: 006-batch-recipe-management
implemented: true
---

# Story: 003-load-recipe-with-lot-and-container

## User Story

**As an** operator
**I want** the selected batch's recipe loaded with every component's target, tolerance, lot and container
**So that** I know exactly what to weigh, from which lot, into which container

## Requirements

FR-3, FR-5, FR-6 · D-02, D-10, D-11 · NFR-2, NFR-15 · C-01 · Q28–Q29 (open with FCI)

## Acceptance Criteria

- [ ] **Given** B-24187, **When** its station recipe is loaded, **Then** exactly 5 lines in sequence 1–5 are returned, matching the scenario table (e.g. seq 1 Remazol Brill. Blue RSPL · DYE-1180 · 1240000 mg ± 6000 mg · g · lot 2026-0341 · container C-09 · tare 214000 mg)
- [ ] **Given** the recipe, **When** returned, **Then** it includes the shade ("Recipe · Teal 4C") and the component count
- [ ] **Given** Yellow RGB, **When** returned, **Then** "LOT 2026-0387", "CONTAINER C-12", tare 214.0 g; Sodium Sulphate → D-03, 1.850 kg
- [ ] **Given** the container master, **When** it is changed in the seed or configuration, **Then** the tare changes without a code change (NFR-15)
- [ ] **Given** selection, **When** timed, **Then** the recipe is available in ≤ 3 s (NFR-2)
- [ ] **Given** WeighingMS, **When** inspected, **Then** it has no endpoint that edits a recipe (read-only, C-01)

## UI/UX Impact

V2 rail header and rows; weigh header meta "DYE-4471 · LOT 2026-0387 · CONTAINER C-12 · TARE 214.0 g".

## API Dependencies

Consumes `OrgatexGateway.getRecipe`. Provides the station recipe endpoint and a container list.

## Test Expectations

- Jest: merging recipe and container (mocked gateway).
- Supertest: B-24187 recipe payload equals the scenario table; NFR-2 timing assertion.

## Technical Notes

- Container per component comes from the seed mapping (D-10); container identity and scanning are open (Q28–Q29).
- Container master in schema `weighingms`.

## Dependencies

### Requires
- 001/001

### Enables
- 004/001, 004/002, 004/003, 006/003

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Component with no mapped container | Recipe still loads; component flagged `CONTAINER_MISSING`; confirm blocked by 004 |

## Out of Scope

- Lot scanning (deferred, D-10)
