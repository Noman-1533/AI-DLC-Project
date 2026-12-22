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
npm run db:seed           # load server/prisma/seed/training-scenario.json (Dummy OrgaTEX data + WeighingMS container master)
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
- `npm run db:reset` drops, migrates and reseeds the development database. Use it for a clean demo: the training reset (`POST /api/_sim/reset`) restores the dummies only and leaves WeighingMS sessions in place (a session left ACTIVE is simply resumed).

## Layout

| Path | Content |
|---|---|
| `server/src/modules/dummy-orgatex` | **Training substitute** for OrgaTEX. The only owner of the `orgatex` schema. |
| `server/src/modules/orgatex-gateway` | `ORGATEX_GATEWAY` port + `DummyOrgatexAdapter` (HTTP, SC-1) |
| `server/src/modules/dummy-devices` | **Training substitute** for the station devices: the two dummy scales and the scanner |
| `server/src/modules/scale-gateway` | `SCALE_GATEWAY` port + `DummyScaleAdapter` (HTTP, SC-1); a reading older than 2 s counts as offline |
| `server/src/modules/scanner-gateway` | `SCANNER_GATEWAY` port + `DummyScannerAdapter` (scanner status over HTTP, SC-1) |
| `server/src/modules/dummy-printer` | **Training substitute** for the ticket printer: `POST /api/tickets`, printer status; print jobs kept in memory |
| `server/src/modules/printer-gateway` | `PRINTER_GATEWAY` port + `DummyPrinterAdapter` (HTTP, SC-1); a printer outage is `PRINTER_UNAVAILABLE`, a rejected ticket `VALIDATION_FAILED` |
| `server/src/modules/batches` | **WeighingMS station API** (`/api/station/...`): batch queue, selection (RELEASED → WEIGHING, resume), station recipe merged with the container master. Reaches OrgaTEX only through `ORGATEX_GATEWAY` |
| `server/src/modules/weighing` | **Weighing session** (`/api/station/...`): operator picker, start/resume (`POST /api/station/sessions`), session view, the polled live evaluation (`GET /api/station/sessions/{id}/live`: zone, remaining, bar, can-confirm) and the station status strip (`GET /api/station/status`). Scale per component by `SCALE_THRESHOLD_MG` (default 2 000 000 mg) |
| `server/src/modules/training-sim` | **Training only:** `POST /api/_sim/reset`, which every dummy joins |
| `server/src/shared` | Errors (`DomainError`, global filter), config, Prisma, the injectable clock, the scenario reader |
| `server/prisma/seed/training-scenario.json` | **The single scenario source** (integer milligrams). Its `weighingms` section holds the operators (R. Karim · Shift A) and the container master (containers, tares, assignments), loaded by `npm run db:seed`; change a tare there and reseed — no code change |
| `client/` | **Station HMI** (React 18 + Vite): the dark device frame, top bar, operator picker, status strip (polls `GET /api/station/status` every second) and V1 "Select batch" (touch a row or scan with a keyboard-wedge scanner). Presentation only: it holds no scenario data and decides no rule |
| `client/src/api` | The typed API client, the only code that calls `fetch` (ESLint rule + architecture test); server errors arrive as `ApiError` with the server's code |
| `client/src/i18n/en.ts` | Every operator-facing string (English) |

## Training accounts

Training-grade identities from `server/prisma/seed/training-scenario.json` (D-12, T-03). They are **not** production security.

| Who | Id | Use |
|-----|----|-----|
| Operator R. Karim · Shift A | `OP-01` | Chosen at start-up |
| Training Supervisor | `SUP-01` | Supervisor override (bolt 012): **training PIN `2468`** |

The seed file stores only the PIN's scrypt hash; the PIN is never logged or returned by the API. To change the training PIN, hash the new one with the server's `ScryptPinHasher` (`server/src/modules/weighing/infrastructure/scrypt-pin-hasher.ts`), put the hash in the scenario's `weighingms.supervisors[].pinHash`, update this table and run `npm run db:seed`.

## Training-only controls (`/api/_sim`)

These drive the dummies for demos and failure tests. They do not exist in the real systems, and
production-path WeighingMS code never calls them (an architecture test enforces this).

| Endpoint | Effect |
|---|---|
| `POST /api/_sim/reset` | Restores the training scenario (seed reloaded, postings deleted, every fault cleared, every scale back to 0 g with no tare, scan log and print jobs emptied, ticket ids restart at `TKT-000001`) |
| `POST /api/_sim/orgatex/fault` `{"unavailable": true}` | Every `/api/batches…` endpoint answers `503 ORGATEX_UNAVAILABLE`; `false` restores it |
| `GET /api/_sim/orgatex/fault` | Current OrgaTEX fault state |
| `GET /api/_sim/orgatex/postings?batchId=…` | Consumption postings the Dummy OrgaTEX received |
| `POST /api/_sim/scales/{scaleId}/dispense` `{"landingMg": 94200}` | The weight rises fast, eases in and settles, stable, at the landing value |
| `POST /api/_sim/scales/{scaleId}/overshoot` `{"targetMg": 94000, "toleranceMg": 500}` | Pours past the upper limit; settles at target + 4.8 × tolerance (96.4 g here) |
| `POST /api/_sim/scales/{scaleId}/set-weight` `{"weightMg": 93500}` | Shows exactly this net weight at once, stable (boundary tests) |
| `POST /api/_sim/scales/{scaleId}/remove` `{"weightMg": 2000}` | Takes material off; the weight eases down |
| `POST /api/_sim/scales/{scaleId}/fault` `{"offline": true}` | That scale's weight and tare answer `503 SCALE_UNAVAILABLE`; its status reports offline |
| `POST /api/_sim/scales/{scaleId}/fault` `{"stale": true}` | The reading and its timestamp stop updating; after 2 s the scale gateway treats the scale as offline |
| `GET /api/_sim/scales/{scaleId}/fault` | Current scale fault switches (send `false` to restore; the simulated weight is kept) |
| `POST /api/_sim/scanner/scan` `{"code": "B-24187"}` | Records a scan and returns the keyboard-wedge keystrokes (code + Enter); `503 SCANNER_UNAVAILABLE` while offline |
| `GET /api/_sim/scanner/scans` | Scans injected since the last reset |
| `POST /api/_sim/scanner/fault` `{"offline": true}` | Scanner status reports offline and scans are refused; `false` restores it |
| `GET /api/_sim/scanner/fault` | Current scanner fault state |
| `POST /api/_sim/printer/fault` `{"unavailable": true}` | `POST /api/tickets` answers `503 PRINTER_UNAVAILABLE` and stores nothing; printer status reports offline; `false` restores it |
| `GET /api/_sim/printer/fault` | Current printer fault state |
| `GET /api/_sim/printer/jobs` | Print jobs received since the last reset (ticket id, batch, time, preview, the ticket as received) |

The dummy scales are `scale-3kg` (precision, 100 mg steps) and `scale-32kg` (floor, 1 g steps). All weights are
net integer milligrams; WeighingMS reads them through `GET /api/scales/{scaleId}/weight` and tares through
`POST /api/scales/{scaleId}/tare`.

The Dummy Printer takes a print-ready ticket on `POST /api/tickets` (`batchId`, `header`, up to 100 `lines` of
80 characters, `barcode` `{"symbology": "CODE128", "data": "B-24187"}`) and answers `201` with the ticket id and a
plain-text preview. Composing the ticket from the weighing records arrives in bolt 015.

## Notes

- NestJS 12 ships as ES modules only. Jest therefore runs with `--experimental-vm-modules`; `npm test` does this for you.
- A root `overrides` entry pins one React 18 copy for the whole workspace.
