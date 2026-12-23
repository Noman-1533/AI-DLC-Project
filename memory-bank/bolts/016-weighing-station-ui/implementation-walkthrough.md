---
stage: implement
bolt: 016-weighing-station-ui
created: 2026-12-23T07:17:18Z
---

## Implementation Walkthrough: weighing-station-ui (bolt 016)

### Summary

V3 "Confirm & print" is built.

**Opening the screen.** When the last confirmation (or a supervisor override) completes the batch, WeighView hands the COMPLETE session and the confirm answer's `completion` to the App. The App then shows **DoneView**, with no extra summary request.

**Summary.** It reproduces the prototype's rows from the API: 5 of 5, YES/NO, 35.322 kg, "6 min 41 s", R. Karim.

**Written to OrgaTEX.**
- When confirmed: "CONFIRMED hh:mm:ss", the server time shown in station-local time.
- When pending: "PENDING · OrgaTEX unavailable" with a **Retry** key that calls the write-back retry.
- The note under the summary follows the write-back state.

**Ticket preview.** It shows the server's composed lines, and its Code 128 SVG as an image.

**Print ticket (F1).**
- A successful print shows "Ticket printed · TKT-…", and the key then reads **Reprint ticket**.
- A `503` shows "Printer unavailable" and changes the key to **Retry print (F1)**; the batch stays complete.

**Next batch (F3).** It returns to the queue, which loads again.

**Reopening.** A batch whose write-back is still PENDING now reopens on V3 from the queue; a CONFIRMED batch keeps "Batch already weighed".

No server files changed. The gate passes with 762 server tests and 260 client tests (31 new).

### Structure Overview

- **`views/done/DoneView.tsx`:**
  - Loads the summary only when there is no completion (reopen or reload), and always loads the ticket.
  - Runs one command at a time (print or write-back Retry); F3 stays available.
  - Binds F1 and F3 through `useWeighKeys`.
- **`views/done/TicketPreview.tsx`:**
  - The paper ticket of the prototype.
  - A line of dashes becomes a dashed `<hr>`; every other line is kept exactly, including its spaces.
  - The barcode is `<img src="data:image/svg+xml,…">` of the server SVG.
- **App routing:** a COMPLETE session goes to DoneView, an ACTIVE one to WeighView; the App also keeps the completion handed over with the session.
- **Queue reopen:** on `409 BATCH_ALREADY_WEIGHED`, the queue reads the session named in the error details. If its write-back is PENDING, it hands that session over, and the App's routing opens V3.

### Completed Work

**API client**
- [x] `client/src/api/types.ts`:
  - `WriteBackView`, `CompletionView`, `TicketView`, `PrintResult`;
  - `completedAt` and `writeBack` on `SessionView`;
  - `completion` on `ConfirmResult`.
- [x] `client/src/api/station.ts`: `getSummary`, `retryWriteBack`, `getTicket`, `printTicket`. The two POSTs send no body.

**Screen**
- [x] `client/src/views/done/DoneView.tsx`, `TicketPreview.tsx`, `elapsed.ts` (new).
- [x] `client/src/views/weigh/WeighView.tsx`:
  - `onSession(session, completion)` from confirm and override;
  - the old "All components weighed" panel is removed; the view renders nothing once no component is active.
- [x] `client/src/App.tsx`: completion state, DoneView routing (keyed by session), `onStarted` clears the completion.
- [x] `client/src/views/QueueView.tsx`: `reopenPending`.
- [x] `client/src/hooks/useWeighKeys.ts`: F3 added.
- [x] `client/src/i18n/en.ts`: `done.*` and `elapsed.*` texts. The three `weigh.done.*` texts are removed.
- [x] `client/src/styles/hmi.css`:
  - copied from the prototype: `.done-stage`, `.done-msg`, `.summary`, `.ticket`, and the one-column layout under 820 px;
  - added: `.summary .v.warn` for PENDING, the small Retry key, `.ticket .ln` (`white-space: pre`) and the barcode image.

**Tests**
- [x] `views/done/DoneView.test.tsx` (17, new):
  - the summary from the completion, with no summary request;
  - NO for an override;
  - loading from the summary route, and its failure with Try again;
  - CONFIRMED with its time and the prototype note;
  - PENDING with the reason; Retry → CONFIRMED; Retry still PENDING; an unknown code shown as sent; a Retry call that fails;
  - the preview (exact lines, three rules, barcode image from the server SVG, batch id), and a ticket that can't be composed;
  - F1 print, then "Reprint ticket"; a reprint with its REPRINT line;
  - printer 503 → "Printer unavailable", then Retry print → 201; other print errors;
  - busy keys disabled with F1 ignored and F3 still working;
  - Next batch by touch; a late answer after closing is ignored.
- [x] `views/done/elapsed.test.ts` (6, new).
- [x] `api/station.test.ts` (+2): paths and methods of the four calls, with the session id encoded.
- [x] `views/QueueView.test.tsx` (+4): a PENDING batch reopens; a CONFIRMED batch, an unreadable session, or a 409 without a session id keeps "Batch already weighed".
- [x] `App.test.tsx` (+1): a PENDING batch reopens on V3 through the App, and F3 goes back to the queue.
- [x] `views/weigh/WeighView.actions.test.tsx`: the old "All components weighed" test is replaced by two tests. The last confirmation hands over the session and its completion and stops polling; a confirmation that doesn't complete the batch hands over none.
- [x] `__fixtures__/station.ts`: `completeSession`, the CONFIRMED and PENDING write-backs and completions (35 322 100 mg, 401 000 ms), and the composed B-24187 `TICKET`.

### Key Decisions (as approved)

1. **Reprint label:** "Reprint ticket" once `printed.count > 0` (bolt 015's story 005/003).
2. **Queue reopen:** only for a PENDING write-back.
3. **A Retry that fails again:** the row stays PENDING and shows the reason (`PENDING · OrgaTEX unavailable`); a failed Retry call shows its code.
4. **The note:** the prototype sentence (machine from the session) when CONFIRMED; a plain "not yet posted" sentence while PENDING.
5. **The barcode:** the server SVG as an `<img>` data URL, with no `dangerouslySetInnerHTML`.
6. **The prototype's "Label content is invented." note:** not carried over.

### Deviations from Plan

1. **`useWeighKeys` gained F3.** The plan expected no change, but the hook only bound F1, F2 and F4. F3 is now bound too; on V2 it has no handler and does nothing.
2. **The queue hands a reopened session to `onStarted` instead of using a new prop.** The App decides by `status`: COMPLETE goes to V3.
3. **Ticket lines are left-aligned as the server composed them.** The prototype centres "ALL WITHIN TOLERANCE". The client shows the 32 columns as given and doesn't re-lay the ticket out, so the preview matches what the printer gets. It's worth a look in the Step 28 comparison.
4. **The print and Retry status line reuses the V2 message styling** (`.weigh-msg`), the line under the keys.

### Dependencies Added

None.

### Not yet verified

- The screen in a real browser: the layout against the prototype, the barcode image, and the live CONFIRMED and PENDING flow.
- The evidence images (`STEP-26-ui.png`, `STEP-27-ticket-ui.png`).

Both come in the Test stage, on the built client and server.
