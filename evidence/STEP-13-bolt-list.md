# STEP 13 — Bolt list (Construction Agent)

Generated 2026-11-05T06:37:57Z by scanning `memory-bank/bolts/*/bolt.md` frontmatter (read-only; nothing modified).

| # | Bolt ID | Unit | Description | Type | Requires | Status |
|---|---|---|---|---|---|---|
| 1 | 001-orgatex-integration | 001-orgatex-integration | Platform foundation + Dummy OrgaTEX read contract + scenario seed | Simple | — | planned — **ready ✅** |
| 2 | 002-orgatex-integration | 001-orgatex-integration | Dummy OrgaTEX write side: status, idempotent consumption, fault + reset | Simple | 001-orgatex-integration | planned — blocked 🚫 (waiting on dependencies) |
| 3 | 003-device-integration | 002-device-integration | Dummy Scale API + weight simulation | Simple | 001-orgatex-integration | planned — blocked 🚫 (waiting on dependencies) |
| 4 | 004-device-integration | 002-device-integration | Scale offline detection + Dummy Scanner | Simple | 003-device-integration | planned — blocked 🚫 (waiting on dependencies) |
| 5 | 005-ticket-printing | 005-ticket-printing | Dummy Printer API + PRINTER_GATEWAY | Simple | 001-orgatex-integration | planned — blocked 🚫 (waiting on dependencies) |
| 6 | 006-batch-recipe-management | 003-batch-recipe-management | Station batch queue, selection and recipe | Simple | 002-orgatex-integration | planned — blocked 🚫 (waiting on dependencies) |
| 7 | 007-weighing-session | 004-weighing-session | Weighing session core: aggregate, scale selection, tolerance evaluation, station status | DDD | 003-device-integration, 004-device-integration, 005-ticket-printing, 006-batch-recipe-management | planned — blocked 🚫 (waiting on dependencies) |
| 8 | 008-weighing-station-ui | 006-weighing-station-ui | Station shell, status strip and Select-batch screen | Simple | 006-batch-recipe-management, 007-weighing-session | planned — blocked 🚫 (waiting on dependencies) |
| 9 | 009-weighing-station-ui | 006-weighing-station-ui | Weigh screen: live readout, rail, header, bar + training simulation panel | Simple | 008-weighing-station-ui, 007-weighing-session, 004-device-integration | planned — blocked 🚫 (waiting on dependencies) |
| 10 | 010-weighing-session | 004-weighing-session | Tare, identity, confirmation and component progression | DDD | 007-weighing-session | planned — blocked 🚫 (waiting on dependencies) |
| 11 | 011-weighing-station-ui | 006-weighing-station-ui | Weigh screen actions: OK (F1), Re-tare (F2), Quit (F4), scan verify | Simple | 009-weighing-station-ui, 010-weighing-session | planned — blocked 🚫 (waiting on dependencies) |
| 12 | 012-weighing-session | 004-weighing-session | Overshoot detection, surplus and supervisor override | DDD | 010-weighing-session | planned — blocked 🚫 (waiting on dependencies) |
| 13 | 013-weighing-station-ui | 006-weighing-station-ui | Overshoot panel and supervisor override dialog | Simple | 011-weighing-station-ui, 012-weighing-session | planned — blocked 🚫 (waiting on dependencies) |
| 14 | 014-weighing-session | 004-weighing-session | Batch completion, idempotent OrgaTEX write-back with Retry, history and audit | DDD | 012-weighing-session, 002-orgatex-integration | planned — blocked 🚫 (waiting on dependencies) |
| 15 | 015-ticket-printing | 005-ticket-printing | Ticket composition from records, print action, reprint | Simple | 014-weighing-session, 005-ticket-printing | planned — blocked 🚫 (waiting on dependencies) |
| 16 | 016-weighing-station-ui | 006-weighing-station-ui | Confirm & print screen: summary, write-back status, ticket preview, next batch | Simple | 013-weighing-station-ui, 014-weighing-session, 015-ticket-printing | planned — blocked 🚫 (waiting on dependencies) |
| 17 | 017-weighing-station-ui | 006-weighing-station-ui | Playwright end-to-end: full B-24187 flow and failure scenarios | Simple | 016-weighing-station-ui | planned — blocked 🚫 (waiting on dependencies) |

Total 17 · in progress 0 · planned 17 · complete 0 · executable now: 001-orgatex-integration

**Next executable bolt:** `001-orgatex-integration` (unit `001-orgatex-integration`, Simple: Plan → Implement → Test).
