import { B24187, expect, test } from './fixtures';

// Workbook Step 29: this spec's trace (a screenshot of every step) is the source of the
// STEP-29-e2e-video evidence. Playwright's own video needs its ffmpeg download (not installed).
test.use({ trace: 'on' });

test.describe('Workbook Step 29 - the complete B-24187 batch (story 006/008 AC1)', () => {
  test('queue → 5 components → V3 35.322 kg → OrgaTEX CONFIRMED (1 posting) → ticket → WEIGHED', async ({
    station,
    api,
    page,
  }) => {
    await station.open();
    await expect(station.queueRow('B-24187')).toContainText('RELEASED');
    await station.openBatch('B-24187');

    // Recipe loaded: five components, the dyes on the 3 kg scale, the auxiliaries on the 32 kg.
    for (const c of B24187) {
      await expect(station.rail(c.seq)).toContainText(c.name);
      await expect(station.rail(c.seq)).toContainText(c.scaleId === 'scale-3kg' ? '3 kg' : '32 kg');
    }

    for (const [i, c] of B24187.entries()) {
      const before = i > 0 ? B24187[i - 1] : undefined;
      await station.weigh(c, {
        previousOnScale: before?.scaleId === c.scaleId ? before.weight : undefined,
      });
    }

    // V3 opens straight from the last confirm.
    const summary = page.locator('.done-msg');
    await expect(summary.getByText('Batch B-24187 weighed')).toBeVisible();
    const row = (k: string) =>
      summary.locator('.summary .r', { has: page.locator('.k', { hasText: k }) });
    await expect(row('Components weighed')).toContainText('5 of 5');
    await expect(row('All within tolerance')).toContainText('YES');
    await expect(row('Total dispensed')).toContainText('35.322 kg');
    await expect(row('Operator')).toContainText('R. Karim');
    await expect(row('Written to OrgaTEX')).toContainText(/CONFIRMED \d{2}:\d{2}:\d{2}/);
    expect(await api.postings('B-24187')).toBe(1);

    // The ticket: preview with the barcode of B-24187, printed with 201.
    const ticket = page.locator('.ticket');
    await expect(ticket.getByRole('img', { name: 'Code 128 barcode of B-24187' })).toBeVisible();
    await expect(ticket).toContainText('B-24187');
    const printed = page.waitForResponse((r) => r.url().endsWith('/ticket/print'));
    await page.getByRole('button', { name: /^Print ticket/ }).click();
    expect((await printed).status()).toBe(201);
    await expect(station.message).toHaveText(/^Ticket printed · TKT-\d+$/);

    // Next batch (F3): the queue shows B-24187 WEIGHED.
    await page.keyboard.press('F3');
    await expect(station.queueRow('B-24187')).toContainText('WEIGHED');
  });
});
