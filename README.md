# WeighingMS — Assisted Dyestuff Weighing Station (training build)

WeighingMS runs against **Dummy** OrgaTEX, Scale, Scanner and Printer systems that live in the same server.
The dummies are training substitutes only. AI-DLC artifacts are in `memory-bank/`.

## Prerequisites

- Node.js 24+ and npm 11+
- Docker Desktop (for PostgreSQL 16)

## First run

```bash
cp .env.example .env      # training-only local credentials; .env is git-ignored
npm install               # also generates the Prisma client
npm run db:up             # PostgreSQL 16 on host port 5433 (databases weighingms + weighingms_test)
npm run db:migrate        # apply migrations
npm run db:seed           # load server/prisma/seed/training-scenario.json
npm run dev               # NestJS :3000 (/api) + Vite :5173 (proxies /api)
```

- **UI (dev):** http://localhost:5173
- **API:** http://localhost:3000/api
- **Swagger:** http://localhost:3000/api/docs

## Single-port run

```bash
npm run build && npm start   # NestJS serves /api and the built UI on :3000
```

## Quality gate

```bash
npm run check   # Prettier check, ESLint (type-aware), TypeScript, Jest (server), Vitest (client)
```

- Server tests use the isolated `weighingms_test` database. Jest's global setup migrates and seeds it.
- `npm run db:reset` drops, migrates and reseeds the development database.

## Layout

| Path | Content |
|---|---|
| `server/src/modules/dummy-orgatex` | **Training substitute** for OrgaTEX. The only owner of the `orgatex` schema. |
| `server/src/modules/orgatex-gateway` | `ORGATEX_GATEWAY` port + `DummyOrgatexAdapter` (HTTP, SC-1) |
| `server/src/modules/training-sim` | **Training only:** `POST /api/_sim/reset`, which every dummy joins |
| `server/src/shared` | Errors (`DomainError`, global filter), config, Prisma |
| `server/prisma/seed/training-scenario.json` | **The single scenario source** (integer milligrams) |
| `client/` | React 18 + Vite (station UI from bolt 008) |

## Training-only controls (`/api/_sim`)

These drive the dummies for demos and failure tests. They do not exist in the real systems, and
production-path WeighingMS code never calls them (an architecture test enforces this).

| Endpoint | Effect |
|---|---|
| `POST /api/_sim/reset` | Restores the training scenario (seed reloaded, postings deleted, faults cleared) |
| `POST /api/_sim/orgatex/fault` `{"unavailable": true}` | Every `/api/batches…` endpoint answers `503 ORGATEX_UNAVAILABLE`; `false` restores it |
| `GET /api/_sim/orgatex/fault` | Current OrgaTEX fault state |
| `GET /api/_sim/orgatex/postings?batchId=…` | Consumption postings the Dummy OrgaTEX received |

## Notes

- NestJS 12 ships as ES modules only. Jest therefore runs with `--experimental-vm-modules`; `npm test` does this for you.
- A root `overrides` entry pins one React 18 copy for the whole workspace.
