---
stage: plan
bolt: 016-weighing-station-ui
created: 2026-12-23T06:51:44Z
---

## Implementation Plan: weighing-station-ui (bolt 016)

### Objective

**V3 "Confirm & print"** (prototype L567-616): the screen the station shows when a batch is complete. All values come from the API; the prototype's values were fixed text (DV-9).

- **Summary:** "Batch B-24187 weighed"; Components weighed 5 of 5; All within tolerance YES/NO; Total dispensed 35.322 kg; Elapsed; Operator.
- **Written to OrgaTEX:** CONFIRMED hh:mm:ss, or PENDING with a Retry key.
- **Ticket preview:** the composed ticket with its server-made Code 128 barcode.
- **Print ticket (F1):** prints, with "Printer unavailable" and Retry on failure.
- **Next batch (F3):** back to the queue, where B-24187 shows WEIGHED.

This completes the application flow in the browser for Workbook Steps 26-27 (UI), and is the input for the Step 28 comparison with the prototype.

### Story in scope

- **006-completion-screen-and-ticket** (Must). Requirements: FR-16, FR-17, FR-18 (UI), FR-20 AC3 and AC5, NFR-11, ui-analysis V3.

No server change is planned. Bolts 014 and 015 already provide every endpoint this screen needs.

---

### 1. What will change?

#### 1. Opening V3

**After the last confirmation (or override):**
- The confirm answer carries `completion` (summary + write-back) and a COMPLETE session. The client keeps both, and the App shows **DoneView** instead of WeighView.
- This replaces today's "All components weighed / Back to queue" panel, and saves a second request (bolt 014 finding).

**Reopening a batch whose write-back is still PENDING** (story edge case: "Next batch while PENDING → retryable when reopened"):
- Today, touching or scanning that batch in the queue gets `409 BATCH_ALREADY_WEIGHED`, because the queue still shows it as WEIGHING.
- The 409 carries the session id. When it does, the client reads the session; if its write-back is PENDING, it opens DoneView for it.
- A batch already CONFIRMED (WEIGHED) keeps today's "Batch already weighed" message (decision 2).

#### 2. DoneView: left column (prototype `.done-msg`)

**Heading:** `Batch {batchId} weighed`, in green.

**Summary rows**, from `GET /api/station/sessions/:id/summary` or the confirm answer:

| Row | Value |
|---|---|
| Components weighed | `5 of 5` |
| All within tolerance | `YES` (green) / `NO` |
| Total dispensed | `35.322 kg` (from `totalDispensedMg`, kg with 3 decimals) |
| Elapsed | `6 min 41 s` (from `elapsedMs`; `41 s` under a minute) |
| Operator | `R. Karim` |
| Written to OrgaTEX | `CONFIRMED 07:48:22` (green; `confirmedAt` in station time), or `PENDING` with a **Retry** key |

**Retry on the write-back row** calls `POST …/write-back`. The answer updates the row:
- CONFIRMED with its time; or
- still PENDING, with the reason "OrgaTEX unavailable" from `lastErrorCode` (decision 3).
- The key is disabled while the call runs.

**Note under the summary** (decision 4):
- CONFIRMED: the prototype sentence, with the machine from the session: "Actual consumption posted against the batch. Container released for transport to JET-04."
- PENDING: "Consumption not yet posted to OrgaTEX. The batch is complete; retry when OrgaTEX is reachable."

**Keys:**
- **Print ticket (F1)**, green like the prototype's `key ok`.
- **Next batch (F3)**: back to the queue, which reloads and shows B-24187 as WEIGHED.
  - While the write-back is PENDING, the queue shows the batch as WEIGHING. It can be reopened as described in section 1.

#### 3. DoneView: right column (prototype `.ticket`)

**The preview** comes from `GET …/ticket`:
- the header, centred and bold;
- the ticket lines in monospace, with each 32-dash rule drawn as the prototype's dashed rule;
- the barcode: the **server's SVG**, shown as an image, `<img src="data:image/svg+xml,…">`. It is not drawn again in the client (story technical note) and not injected as HTML (decision 5);
- the batch id text under the barcode.

**After a print**, the preview shows the printed ticket from the print answer, including the REPRINT line for a reprint.

#### 4. Printing

**F1 or a touch** calls `POST …/ticket/print`. On `201` the status line shows "Ticket printed · TKT-000001".

**On `503 PRINTER_UNAVAILABLE`:** the alert "Printer unavailable", and the key becomes **Retry print (F1)**. It is the same call; the batch stays complete (FR-20 AC3). Any other error shows its message from the existing error texts.

**After the first successful print, the key reads "Reprint ticket (F1)"** (decision 1).

**While a print or a write-back Retry runs,** both keys are disabled and F1 is ignored. F3 stays available.

#### 5. Texts and style

- New `done.*` texts in `i18n/en.ts`.
- The prototype's `.done-stage`, `.done-msg`, `.summary`, `.ticket` and `.key.ok` styles, copied into `hmi.css`, including the one-column layout on narrow screens (ui-analysis 2.5).
- The prototype's "Label content is invented." note is a design-review annotation and is not carried over (decision 6).

---

### 2. Which files will be created or modified?

**Client**

| File | Change |
|---|---|
| `client/src/api/types.ts` | `CompletionView`, `WriteBackView`, `TicketView`, `PrintResult`; `completion` on `ConfirmResult` and `OverrideResult` |
| `client/src/api/station.ts` | `getSummary`, `retryWriteBack`, `getTicket`, `printTicket` |
| `client/src/views/done/DoneView.tsx` | New: V3 (summary, write-back row + Retry, note, keys F1/F3, status line) |
| `client/src/views/done/TicketPreview.tsx` | New: paper-styled ticket with the SVG barcode |
| `client/src/views/done/elapsed.ts` | New: `elapsedText(ms)` → "6 min 41 s" |
| `client/src/views/weigh/WeighView.tsx` | Hand the confirm/override `completion` up; the old "All components weighed" panel goes |
| `client/src/App.tsx` | COMPLETE session → DoneView; keeps the completion from the confirm answer |
| `client/src/views/QueueView.tsx` | `BATCH_ALREADY_WEIGHED` with a session whose write-back is PENDING → open DoneView |
| `client/src/hooks/useWeighKeys.ts` | Reused for F1/F3 (no change expected) |
| `client/src/i18n/en.ts` | `done.*` texts |
| `client/src/styles/hmi.css` | V3 styles from the prototype |
| `client/src/__fixtures__/station.ts` | Completion, write-back and ticket fixtures (with the real B-24187 values) |

**Tests** (Vitest + React Testing Library)

| File | Change |
|---|---|
| `client/src/views/done/DoneView.test.tsx` | New: see section 5 |
| `client/src/views/done/elapsed.test.ts` | New |
| `client/src/api/station.test.ts` | The four new calls: method, path, no body |
| `client/src/App.test.tsx` / `WeighView.test.tsx` | The last confirm opens V3; the old panel is gone |
| `client/src/views/QueueView.test.tsx` | Reopen a PENDING batch; a CONFIRMED one keeps the message |
| `client/src/architecture.test.ts` | Unchanged rules: no scenario data in the UI (Rule 5), API only through `client/src/api` |

**Evidence**

| File | Content |
|---|---|
| `evidence/STEP-26-ui.png` | V3 after B-24187 in the browser: CONFIRMED with time, and PENDING with Retry (OrgaTEX fault from the training panel), side by side |
| `evidence/STEP-27-ticket-ui.png` | V3 with the ticket preview after Print ticket; and the "Printer unavailable" + Retry state (decision 7) |

### 3. Which requirements and stories are being implemented?

| Story 006 AC | Delivered by |
|---|---|
| AC1: 5th confirm → V3 opens automatically; heading; summary rows; all values from the API | App switch on the COMPLETE session; DoneView from `completion` / summary |
| AC2: write-back confirmed → "Written to OrgaTEX · CONFIRMED hh:mm:ss" with server time | Write-back row from `confirmedAt` |
| AC3: pending → "PENDING" + Retry; Retry calls 004/011 and updates to CONFIRMED | Retry key → `POST …/write-back` |
| AC4: preview renders the composed ticket with a scannable B-24187 barcode | TicketPreview from `GET …/ticket`, server SVG |
| AC5: F1 prints (201); printer unavailable → "Printer unavailable" + Retry; batch stays complete | Print key and Retry print |
| AC6: F3 → V1 shows B-24187 as WEIGHED | Next batch → queue reload |
| Edge: Next batch while PENDING → allowed; retryable when reopened | F3 is always allowed; queue reopen (section 1) |

**Other requirements:**
- FR-16 AC1, AC4 and AC5, and FR-17 AC4 (UI).
- FR-18 AC1 and AC2 (UI).
- FR-20 AC3 (printer down → error + Retry, batch complete) and AC5 (OrgaTEX down → PENDING + Retry).
- NFR-11: keys work by touch and F-keys.

### 4. Which APIs are involved? (all existing)

| Method | Path | Used for |
|---|---|---|
| POST | `/api/station/sessions/:id/components/:seq/confirm` · `/override` | `completion` in the answer opens V3 |
| GET | `/api/station/sessions/:id/summary` | V3 after a reopen or a reload |
| POST | `/api/station/sessions/:id/write-back` | Retry (OrgaTEX) |
| GET | `/api/station/sessions/:id/ticket` | Preview |
| POST | `/api/station/sessions/:id/ticket/print` | Print / Retry print / Reprint |
| GET | `/api/station/sessions/:id` | Reopen: the session behind a `BATCH_ALREADY_WEIGHED` |
| GET | `/api/station/batches` | Queue after Next batch (WEIGHED) |

### 5. How will this be tested?

| Level | What |
|---|---|
| **RTL: DoneView** | See below |
| **RTL: flow** | The 5th confirm opens V3 (no extra summary request when `completion` is present); Next batch shows the queue; a PENDING batch reopens to V3; a CONFIRMED one shows "Batch already weighed" |
| **API client** | Paths and methods of the four calls |
| **Gate** | `npm run check` green; client tests run with the server suite unchanged |
| **Browser (evidence)** | The built client on the built server (test database): B-24187 weighed with the training panel → V3 CONFIRMED; OrgaTEX fault → V3 PENDING → Retry → CONFIRMED; Print → preview; printer fault → "Printer unavailable" → Retry print |

The DoneView tests cover:
- the summary rows from a fixture with B-24187 values (35.322 kg, "6 min 41 s", YES/NO);
- CONFIRMED with its time;
- PENDING with Retry → CONFIRMED; Retry still failing → still PENDING with the reason;
- the preview lines and the barcode image;
- F1 → print → "Ticket printed" and the "Reprint ticket" label;
- a printer 503 → "Printer unavailable" and Retry print, then 201;
- keys disabled while busy; F3 calls Next batch.

---

### Dependencies

- **Bolt 013:** the Weigh screen, keys and styles.
- **Bolt 014:** completion in the confirm answer, plus summary and write-back Retry.
- **Bolt 015:** ticket compose and print.
- **No new packages.**

### Decisions to approve (raised by this plan)

1. **The "Reprint ticket" label.** Story 006 lists the reprint label as out of scope because 005/003 was a Could. Bolt 015 delivered 005/003, whose UI impact says the Print ticket label becomes "Reprint ticket" after the first successful print.
   - I recommend showing it, from `printed.count`. Otherwise the operator can't tell that the next press prints a REPRINT.
   - Alternative: keep "Print ticket" always.
2. **Only a PENDING batch reopens to V3 from the queue.** A CONFIRMED (WEIGHED) batch keeps "Batch already weighed". Reopening finished batches would be a reprint path from the queue, and story 003 defers reprint from a history screen.
3. **Retry that fails again** keeps PENDING and adds the reason in muted text, for example "PENDING · OrgaTEX unavailable" from `lastErrorCode`, so the operator sees the Retry ran.
4. **The note under the summary follows the write-back state.**
   - The prototype's sentence ("Actual consumption posted… transport to JET-04") is only true once CONFIRMED, so it shows only then, with the machine from the session.
   - While PENDING, one plain sentence says the batch is complete and the posting is still to come.
   - Both are UI texts, not scenario data.
5. **The barcode is the server's SVG shown as an image** (a `data:` URL in `<img>`). It isn't rebuilt in the client (story technical note), and an `<img>` can't run anything inside the SVG, so the client needs no `dangerouslySetInnerHTML`.
6. **The prototype's "Label content is invented." note and its Q18 pin are not carried over.** They are design-review annotations, like the other pins dropped in bolts 008-013.
7. **Evidence:** `STEP-26-ui.png` (the Workbook's name for the Step 26 UI image), plus an extra `STEP-27-ticket-ui.png` showing the preview and the printer error in the station UI. `STEP-27-ticket.png` from bolt 015 stays as it is.

### Out of scope

- **Bolt 017:** the Playwright end-to-end flow and failure scenarios (WB-29/30), and the Step 28 side-by-side comparison.
- **Deferred:** reprint from a history screen (005/003).

### Acceptance criteria (for this bolt)

- [ ] The 5th confirm opens V3 with the B-24187 summary from the API (5 of 5, YES, 35.322 kg, elapsed, R. Karim).
- [ ] "Written to OrgaTEX · CONFIRMED hh:mm:ss", or PENDING + Retry that updates to CONFIRMED.
- [ ] The ticket preview shows the composed ticket and the server's Code 128 of B-24187.
- [ ] F1 prints (201); a printer fault shows "Printer unavailable" + Retry and the batch stays complete.
- [ ] F3 returns to the queue with B-24187 WEIGHED; a PENDING batch can be reopened and retried.
- [ ] Evidence: `STEP-26-ui.png` and `STEP-27-ticket-ui.png`.
- [ ] `npm run check` green.
