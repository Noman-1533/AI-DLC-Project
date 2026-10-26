---
standard: coding-standards
status: approved
approved_by: human
approved_at: 2026-10-26T14:24:00Z
depends_on: [tech-stack, data-stack]
---

# Coding Standards

## Overview

Strict TypeScript everywhere, formatted by Prettier and linted by type-aware ESLint. Code is organised feature-first (one NestJS module per AI-DLC Unit) with pure, framework-free domain rules that are exhaustively unit-tested. Quantities are always integer milligrams and named with an `Mg` suffix.

## Code Formatting

**Tool**: Prettier

**Key Settings**:

- Indentation: 2 spaces
- Quotes: single
- Semicolons: always
- Trailing commas: all
- Print width: 100

**Enforcement**: `npm run check` (format check + lint + typecheck + tests) must pass before any Bolt is marked complete. No pre-commit hooks for now (may be added later).

## Linting

**Tool**: ESLint (flat config)
**Base Config**: `typescript-eslint` recommended-type-checked; `eslint-plugin-react-hooks` on the client
**Strictness**: strict

**Key Rules**:

- `tsconfig` `strict: true` — catch null/undefined and implicit-any bugs.
- `@typescript-eslint/no-explicit-any`: error — use `unknown` and narrow.
- `@typescript-eslint/no-floating-promises`: error — every async call awaited or handled (device/integration calls must never fail silently).
- `@typescript-eslint/no-unused-vars`: error.
- `no-console`: error — use the logger.
- No commented-out code.

## Naming Conventions

| Element | Convention | Example |
|---------|------------|---------|
| Variables / functions | camelCase | `selectScale`, `isWithinTolerance` |
| Classes / types / interfaces | PascalCase, **no `I` prefix** | `OrgatexGateway`, `ToleranceBand` |
| DI tokens | UPPER_SNAKE | `ORGATEX_GATEWAY`, `SCALE_GATEWAY` |
| Constants | UPPER_SNAKE | `WEIGHT_POLL_INTERVAL_MS` |
| Dummy adapters | `Dummy<System>Adapter` | `DummyScaleAdapter`, `DummyPrinterAdapter` |
| **Quantities** | **`Mg` suffix (integer milligrams)** | `targetMg`, `actualMg`, `toleranceMg`, `tareMg` |
| Booleans | `is` / `has` / `can` prefix | `canConfirm`, `isStable`, `hasOvershoot` |
| Event handlers (React) | `handle<Event>` / props `on<Event>` | `handleConfirm`, `onConfirm` |
| React components | PascalCase | `WeighScreen` |
| React hooks | `use` prefix | `useLiveWeight` |

**File Naming**:

- React components: PascalCase — `WeighScreen.tsx`
- NestJS files: kebab-case + role suffix — `batch.controller.ts`, `tolerance.service.ts`, `batch.module.ts`, `dummy-scale.adapter.ts`
- Utilities: kebab-case — `unit-format.ts`
- Tests: `*.spec.ts` (server), `*.test.ts(x)` (client), `*.e2e.ts` (Playwright)

## File Organization

**Pattern**: Feature-based; one NestJS module per AI-DLC Unit, with light DDD layering inside each module.

**Structure**:

```text
weighingms/
├── server/
│   ├── src/
│   │   ├── modules/<unit>/
│   │   │   ├── domain/            # pure rules & types — no NestJS/Prisma imports
│   │   │   ├── application/       # services / use-cases
│   │   │   ├── infrastructure/    # Prisma repositories, adapters
│   │   │   ├── <unit>.controller.ts
│   │   │   └── <unit>.module.ts
│   │   └── shared/                # errors, logger, PrismaService, unit helpers
│   ├── prisma/                    # schema, migrations, seed
│   └── test/                      # API integration tests (Supertest)
├── client/
│   └── src/
│       ├── api/                   # typed API client — the ONLY place that calls fetch()
│       ├── features/<feature>/    # screens, components, hooks
│       └── shared/                # UI primitives, formatting helpers
└── playwright/                    # E2E specs
```

**Conventions**:

- Unit tests: co-located with the code under test.
- Types: co-located with the module/feature that owns them; shared API DTO types in a shared location agreed during construction.
- Index files: no barrel files except a module's single public entry point.
- Domain code must not import framework, ORM or HTTP code.
- UI components must not contain scenario/business data; all data comes through `client/src/api/`.

## Testing Strategy

**Frameworks**: Jest (server), Vitest + React Testing Library (client), Playwright (E2E)

**Coverage Target**:

- **100% branch coverage** for domain rules: tolerance evaluation, scale selection, component progression, overshoot handling, batch completion.
- **≥ 80%** server code overall.
- No hard coverage gate for UI code.

**Test Types**:

| Type | Tool | When to Use |
|------|------|-------------|
| Unit | Jest / Vitest + RTL | Domain rules, services with mocked gateways, UI components |
| API integration | Jest + Supertest, against `weighingms_test` | Every Dummy API endpoint and WeighingMS endpoint |
| E2E | Playwright | Full B-24187 batch flow; failure scenarios |

**Mandatory test cases** (from the Workbook):

- Tolerance boundaries for 94.0 g ±0.5 g: 93.4 (blocked), 93.5 / 94.0 / 94.5 (allowed), 94.6 (blocked).
- Scale switching: Yellow RGB → 3 kg precision; Sodium Sulphate → 32 kg floor.
- Five-component progression and incomplete-batch blocking.
- Failure scenarios: scale / OrgaTEX / printer unavailable, under/over tolerance, re-tare, quit.

**Conventions**:

- Test naming: behaviour-descriptive — `it('blocks confirmation at 93.4 g for a 94.0 g ±0.5 g target')`.
- Test structure: Arrange-Act-Assert.
- Mock strategy: mock at boundaries only — gateway interfaces in unit tests; real Dummy adapters + test DB in integration/E2E.
- No snapshot tests.
- Test data: from the shared seed scenario or small explicit builders; no hidden magic fixtures.

## Error Handling

**Pattern**: throw (no Result types).

**Custom Errors**: yes — `DomainError` base class with a stable `code` and optional `details`.
Example codes: `OUT_OF_TOLERANCE`, `SCALE_UNAVAILABLE`, `BATCH_NOT_RELEASED`, `ORGATEX_UNAVAILABLE`, `PRINTER_UNAVAILABLE`, `BATCH_INCOMPLETE`.

**API Errors**: a global NestJS exception filter maps errors to HTTP status + body:

```json
{ "error": { "code": "SCALE_UNAVAILABLE", "message": "Human-readable message", "details": {} } }
```

**Client**: typed `ApiError` from the API client; a React error boundary for unexpected errors. Device and integration failures render a defined UI state — never fail silently.

## Logging

**Tool**: NestJS built-in `Logger`
**Format**: text (local training app)

**Levels**:

| Level | Usage |
|-------|-------|
| error | Failed integration calls, unexpected exceptions |
| warn | Handled abnormal conditions (device unavailable, blocked confirmation attempts) |
| info | Business events: batch selected, component confirmed, override, write-back, ticket printed, batch complete |
| debug | High-frequency detail (individual weight readings) |

**Rules**:

- Always log: OrgaTEX / printer / scale calls and failures, confirmations, overrides, consumption write-back, batch completion.
- Never log: supervisor PIN or any credential; per-reading 10 Hz weight values above debug level.

## Commits

- Conventional Commits with the Bolt ID as scope: `feat(bolt-003): tolerance evaluation`, `test(bolt-003): boundary cases`.
- Purpose: trace every code change back to its AI-DLC Bolt.
