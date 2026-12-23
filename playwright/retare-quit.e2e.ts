import { B24187, expect, step30, step30Scenario, test } from './fixtures';

test.describe('Workbook Step 30 - re-tare, quit, incomplete batch (story 006/008 AC5)', () => {
  test('Re-tare: the readout returns to zero', step30Scenario('Re-tare'), async ({ station }) => {
    await station.open();
    await station.openBatch('B-24187');
    await station.expectComponent(B24187[0].name);
    await station.setWeight('600.0');
    await expect(station.confirmKey).toBeDisabled();

    await station.retare();
    await expect(station.weighedNow).toContainText('0.0 g');
    await expect(station.statusLine).toHaveText('DISPENSE — 1240.0 g REMAINING');
    const shown = (await station.weighedNow.locator('.v').textContent())?.trim() ?? '';

    step30(
      'Re-tare',
      'Weight reset: the scale is tared and "Weighed now" returns to 0 (story 004/004)',
      `600.0 g on the scale → Re-tare (F2) → "Scale tared", Weighed now "${shown}", "DISPENSE — 1240.0 g REMAINING"`,
    );
  });

  test(
    'Quit: back to the queue; the batch resumes at the right component',
    step30Scenario('Quit'),
    async ({ station }) => {
      await station.open();
      await station.openBatch('B-24187');
      await station.weigh(B24187[0]);
      await station.weigh(B24187[1], { previousOnScale: B24187[0].weight });
      await station.expectComponent(B24187[2].name);
      await station.setWeight('50.0');

      await station.page.getByRole('button', { name: /^Quit/ }).click();
      const dialog = station.page.getByRole('dialog', { name: 'Quit Remazol Yellow RGB?' });
      await expect(dialog).toContainText('The batch stays WEIGHING and can be resumed.');
      await dialog.getByRole('button', { name: 'Yes, quit' }).click();
      await expect(station.queueRow('B-24187')).toContainText('WEIGHING');

      await station.openBatch('B-24187');
      await station.expectComponent(B24187[2].name);
      await expect(station.rail(1)).toHaveAttribute('data-state', 'confirmed');
      await expect(station.rail(2)).toHaveAttribute('data-state', 'confirmed');
      await expect(station.rail(3)).toHaveAttribute('data-state', 'active');
      await expect(station.page.getByText('2 of 5 components weighed')).toBeVisible();

      step30(
        'Quit',
        'Safe exit: confirmed components kept, the batch stays WEIGHING and resumes at the next component',
        'Quit on Yellow RGB (50.0 g on the scale) → "Yes, quit" → queue shows B-24187 WEIGHING; reopening resumes on ' +
          'Remazol Yellow RGB with Blue RSPL and Red RB ✓, "2 of 5 components weighed"',
      );
    },
  );

  test(
    'Incomplete batch: no completion and no ticket before every component is confirmed',
    step30Scenario('Incomplete batch'),
    async ({ station, api }) => {
      const sessionId = await api.weighB24187(3);
      const complete = await api.call<{ error: { code: string } }>(
        'POST',
        `/station/sessions/${sessionId}/complete`,
      );
      expect(complete.status).toBe(409);
      expect(complete.body.error.code).toBe('BATCH_INCOMPLETE');
      const print = await api.call<{ error: { code: string } }>(
        'POST',
        `/station/sessions/${sessionId}/ticket/print`,
      );
      expect(print.status).toBe(409);
      expect(print.body.error.code).toBe('BATCH_INCOMPLETE');

      await station.open();
      await station.openBatch('B-24187');
      await station.expectComponent(B24187[3].name);
      await expect(station.page.getByText('3 of 5 components weighed')).toBeVisible();
      await expect(station.page.locator('.done-msg')).toHaveCount(0);
      const session = await api.call<{ status: string }>('GET', `/station/sessions/${sessionId}`);
      expect(session.body.status).not.toBe('COMPLETE');

      step30(
        'Incomplete batch',
        'Cannot complete: with components still open there is no completion, no write-back and no ticket',
        `3 of 5 confirmed → POST …/complete ${complete.status} ${complete.body.error.code}, POST …/ticket/print ` +
          `${print.status} ${print.body.error.code}; the station resumes on Sodium Sulphate ("3 of 5 components weighed"), ` +
          `no Confirm & print screen; session ${session.body.status}`,
      );
    },
  );
});
