---
stage: test
bolt: 016-weighing-station-ui
created: 2026-12-23T08:57:59Z
---

## Test Report: weighing-station-ui (bolt 016)

### Summary

- **Tests:**
  - **Client:** 260/260 pass (20 files, Vitest + React Testing Library), 31 more than before this bolt (229).
  - **Server:** 762/762 pass (no server change in this bolt).
  - **Process durability tests** (`npm run test:process`): 3/3 pass.
  - **The full gate** `npm run check` (format, lint, typecheck, server and client tests) passes.
- **Coverage:** the client's is not measured, as in bolts 008, 009, 011 and 013 (no coverage provider is installed). Every new module has its own tests:
  - `DoneView` and `TicketPreview` through `DoneView.test.tsx` (17);
  - `elapsed.ts` through `elapsed.test.ts` (6).
- **Live checks:** the built server served the built client on the test database (port 3988), driven in headless Chrome. Two runs on B-24187, weighed with the prototype's actuals:
  - **Run A, OrgaTEX up:** the CONFIRMED screen, print, reprint, a printer fault with Retry print, then F3 back to the queue.
  - **Run B, OrgaTEX down at the last confirm:** PENDING, F3, the batch reopened from the queue, Retry → CONFIRMED.
  - **Console errors:** none in either run.
- **Evidence:** `evidence/STEP-26-ui.png` (four moments: CONFIRMED, PENDING, reopened, after Retry) and `evidence/STEP-27-ticket-ui.png` (printed, printer unavailable, queue WEIGHED).

### Test Files

- [x] `client/src/views/done/DoneView.test.tsx` (17, new):
  - **Summary:**
    - from the confirm answer, with no extra request;
    - an overridden batch gives NO;
    - with no completion, the summary route is read;
    - a load failure shows its code, Try again, and Next batch still works.
  - **Write-back:**
    - CONFIRMED with the server time and the prototype note;
    - PENDING with Retry, and Retry → CONFIRMED;
    - a failed Retry stays PENDING;
    - an unknown code is shown as sent.
  - **Ticket:**
    - the composed lines, rules as dashed lines, and the server SVG as the image source (byte for byte);
    - a compose failure disables Print.
  - **Print (F1):**
    - printed, then reprinted, with the REPRINT line in the preview;
    - printer unavailable → Retry print;
    - other failures show their code;
    - while a print runs, both keys are disabled and F1 is ignored.
  - **Next batch:** by touch and by F3; a late ticket answer after the screen closed is ignored.
- [x] `client/src/views/done/elapsed.test.ts` (6, new): seconds, minutes and hours formats (the prototype's 401 000 ms → "6 min 41 s"), partial seconds dropped, zero and negative → "0 s".
- [x] `client/src/api/station.test.ts` (+2): `getSummary` and `retryWriteBack`; `getTicket` and `printTicket`, each with its route and no body.
- [x] `client/src/views/QueueView.test.tsx` (+4):
  - `BATCH_ALREADY_WEIGHED` for a PENDING batch reopens it;
  - a CONFIRMED batch keeps "Batch already weighed";
  - a missing session id and a failed `getSession` keep the message.
- [x] `client/src/App.test.tsx` (+1): a PENDING batch reopened from the queue opens V3; F3 returns to the queue.
- [x] `client/src/views/weigh/WeighView.actions.test.tsx` (2 replaced): the last confirm and the override hand the session and its completion to the App.

### Acceptance Criteria Validation

Story 006/006:
- ✅ **AC1, the 5th confirm → V3 opens with "Batch B-24187 weighed", 5 of 5, YES/NO, 35.322 kg, Elapsed, Operator, all from the API:**
  - RTL tests;
  - live run A (the confirm in the UI opened V3 directly);
  - `STEP-26-ui.png` frame 1.
- ✅ **AC2, write-back confirmed → "Written to OrgaTEX · CONFIRMED hh:mm:ss" with the server time:** RTL test; live run A ("CONFIRMED 14:56:38"); frame 1.
- ✅ **AC3, write-back pending → "PENDING" with Retry; Retry updates to CONFIRMED:**
  - RTL tests;
  - live run B: "PENDING · OrgaTEX unavailable", then Retry → "CONFIRMED 14:57:03", with one posting for B-24187 at the Dummy OrgaTEX;
  - frames 2 and 4.
- ✅ **AC4, the preview renders the composed ticket with a scannable barcode of B-24187:**
  - RTL test: the image source is the server's SVG, byte for byte;
  - live: the image loaded (300 × 95, alt "Code 128 barcode of B-24187");
  - that same SVG was decoded as Code 128 "B-24187" by the bolt 015 test (ZXing).
- ✅ **AC5, Print (F1) → printed; printer unavailable → "Printer unavailable" + Retry, the batch stays complete:**
  - RTL tests;
  - live run A: F1 → "Ticket printed · TKT-000001"; reprint → TKT-000002; printer down → the error, the key "Retry print", the write-back still CONFIRMED; Retry print → TKT-000003; 3 printer jobs;
  - `STEP-27-ticket-ui.png` frames 1-2.
- ✅ **AC6, Next batch (F3) → V1 shows B-24187 as WEIGHED:** RTL tests; live run A (queue row "… 5 WEIGHED"); `STEP-27-ticket-ui.png` frame 3.
- ✅ **Edge case, Next batch while PENDING → allowed; the batch stays PENDING and is retryable when reopened:** RTL tests (QueueView, App); live run B (F3, then selecting B-24187 reopened it as PENDING); `STEP-26-ui.png` frame 3.

Bolt expected outcome:
- ✅ **The complete application flow works end to end in the browser:** live runs A and B.
- ✅ **Ready for the WB-28 side-by-side comparison with the prototype:** the bolt 017 input (see Issue 2).

Workbook Steps 26-27 (UI):
- ✅ `STEP-26-ui.png` and `STEP-27-ticket-ui.png` join the bolt 014 and 015 server evidence.

### Issues Found

1. **None in the bolt's code during this stage.**
2. **For the WB-28 comparison:**
   - **Elapsed** shows "8 s" / "9 s", because the evidence run weighed components 1-4 through the API in seconds. The "6 min 41 s" format is covered by the RTL test.
   - **Ticket alignment:** lines are left-aligned as the server composes them, while the prototype centres "ALL WITHIN TOLERANCE" (Implement deviation 3).
3. **After a reprint the preview shows the `*** REPRINT … ***` line** (STEP-27 frame 2). This is the server's composition after a print, as planned.
4. **The barcode could not be decoded from the composite screenshot:** at 1× it is about 1.4 px per module. Scannability rests on the server SVG, which the UI shows unchanged and bolt 015 decoded.

### Notes

- **Where the evidence ran:** the built server serving the built client on `weighingms_test` (port 3988). It is stopped.
- **Fault switches:** the OrgaTEX and printer fault switches (`/api/_sim/…`) were set by the capture script and restored afterwards.
- **Run separation:** sessions were cleared between runs with the test-database helper. The dev database was not touched.
