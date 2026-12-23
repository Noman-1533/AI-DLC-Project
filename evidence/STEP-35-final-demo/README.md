# Step 35 — Final demonstration

**Recorded:** 2026-12-23. The built app (`server/dist`, serving the built client) on `http://localhost:3988`, against `weighingms_test` with the training simulators. Chrome at 1280×900.

**How it was run:**
- The operator's actions are driven through the real UI by `scratchpad/step35/demo.cjs` (Playwright, Chrome). The script is not part of the repository.
- Weights are placed on the dummy scales from the training simulation panel, using the Workbook's actuals: 1241.5 g, 385.4 g, 94.2 g, 23.980 kg and 9.621 kg.
- The yellow caption boxes are added by the recording and are not part of the product.
- `STEP-35-final-demo.mp4` (95 s) is built from frames captured every ~200 ms during the run. `demo-log.txt` records when each screenshot was taken.

| Workbook part | What is shown | File |
|---|---|---|
| Part 1 — Batch | The batch queue from the (Dummy) OrgaTEX API; B-24187 selected by touch | 01-part1-batch-queue.png |
| Part 2 — Recipe | Five components on the recipe rail | 02-part2-recipe-five-components.png |
| Part 3 — Scale | Yellow RGB completed on the 3 kg precision scale | 03-part3-yellow-rgb-3kg-scale.png |
| Part 3 — Scale | Sodium Sulphate: the 32 kg floor scale is selected automatically, and units switch to kg | 04-part3-sodium-sulphate-32kg-scale.png |
| Part 4 — Tolerance | Invalid weight (33 kg on the 32 kg scale, reading out of range): confirmation blocked | 05-part4-invalid-weight-blocked.png |
| Part 4 — Tolerance | Over tolerance (24.500 kg): blocked; the surplus panel shows recovery options | 06-part4-over-tolerance-blocked.png |
| Part 4 — Tolerance | Tolerance reached (23.980 kg): confirmation enabled | 07-part4-within-tolerance-enabled.png |
| Part 5 — Complete | All five components; total 35.322 kg; written to OrgaTEX: CONFIRMED | 08-part5-batch-complete.png |
| Part 6 — Integration | The OrgaTEX API request: the consumption posting as received by the Dummy OrgaTEX | 09-part6-orgatex-request.png |
| Part 6 — Integration | The successful response: write-back CONFIRMED, with OrgaTEX's postingId stored | 10-part6-orgatex-response.png |
| Part 6 — Integration | The stored transaction: the weighing records of B-24187 | 11-part6-stored-transaction.png |
| Part 7 — Ticket | Ticket generated and printed (Reprint is now offered) | 12-part7-ticket-printed.png |
| Part 7 — Ticket | Printed output: the job as received by the Dummy printer | 13-part7-printer-job.png |
| Part 8 — Automated test | Playwright report: 14 of 14 passed (Step 29 run) | 14-part8-playwright-result.png |
