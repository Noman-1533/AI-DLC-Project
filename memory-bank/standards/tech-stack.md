---
standard: tech-stack
status: approved
approved_by: human
approved_at: 2026-10-26T14:13:48Z
---

# Tech Stack

## Overview

WeighingMS is a single-station, full-stack TypeScript web application: a React + Vite station UI backed by a NestJS server that hosts the training-time Dummy APIs (OrgaTEX, Scale, Scanner, Printer) behind injectable adapters. It runs locally as one Node process for training and demonstration.

## Languages

**TypeScript (strict mode)** for both client and server.

- One language across the stack; shared types keep UI and API contracts aligned.
- Type safety matters for weighing domain logic (targets, tolerances, units).

## Framework

### Frontend — React 18 + Vite (SPA)

- The station is a single-terminal kiosk-style app; no SSR/SSG is needed.
- Components map onto the supplied prototype's three views (Select batch / Weigh / Confirm & print); the prototype's visual design is preserved.
- The UI obtains all scenario data through the APIs — no data hard-coded in components.

### Backend — Node.js + NestJS

- Chosen by the team (preferred over Express) for its module / provider / dependency-injection structure.
- Nest **modules map onto AI-DLC Units**.
- Every external system is accessed through an **interface + injectable adapter** (BRD IR-07):
  `OrgatexGateway`, `ScaleGateway`, `ScannerGateway`, `PrinterGateway` — bound to `Dummy*Adapter` implementations for training. Replacing a dummy with a real integration is a provider-binding change only.
- Validation via NestJS pipes / DTOs; errors via exception filters.
- Accepted overhead: more boilerplate than Express (module + controller + service per feature) and decorator TS settings (`experimentalDecorators`, `emitDecoratorMetadata`).

### Live weight

- REST polling of `GET /api/scales/:scaleId/weight` at ~10 Hz (BRD IR-10 / NFR-01 intent).
- SSE is a possible later upgrade; not in the initial scope.

### Quantity arithmetic

- **Fixed-point only** (BRD NFR-16): quantities handled as integer base units (e.g. milligrams) or via `decimal.js`. Floating point is not permitted for weight/tolerance comparisons. Exact choice confirmed in coding-standards.

## Authentication

**None (training only).**

- Operator identified by selection at session start.
- Supervisor override uses a dummy supervisor PIN.
- This is training behaviour, not a production authentication design (BRD FR-34/FR-35 remain to be designed against real FCI identity sources).

## Infrastructure & Deployment

**Local only.**

- Development: Vite dev server (client) + NestJS (server) on `localhost`.
- Demo/run: NestJS serves the API under `/api` and the built React UI from the same origin/port.
- No cloud deployment in scope; revisit in Operations if required.

## Package Manager

**npm** with **workspaces**:

```text
weighingms/
├── server/   # NestJS (API + Dummy adapters)
└── client/   # React + Vite (station UI)
```

## Testing Tooling (headline — detailed in coding-standards)

- Server: **Jest** (NestJS default; works with decorators) + Supertest for API tests.
- Client: **Vitest** + React Testing Library.
- End-to-end: **Playwright** (required by the workbook).

## Decision Relationships

- NestJS DI ⇄ adapter requirement (IR-07): the reason NestJS was preferred; dummy vs real systems differ only in provider binding.
- NestJS ⇄ Jest: Jest chosen server-side to avoid decorator-metadata friction with Vitest.
- npm workspaces ⇄ separate client/server packages, while still serving as one process for the demo.
- Training-only auth ⇄ dummy integrations: both are explicitly training substitutes, not production contracts.
