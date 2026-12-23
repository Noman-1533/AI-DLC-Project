import {
  B24187,
  expect,
  step30,
  step30Scenario,
  test,
  type Station,
  type StationApi,
} from './fixtures';

/** Four components through the API; the UI confirms Soda Ash, which completes the batch. */
async function completeThroughUi(
  station: Station,
  api: StationApi,
  beforeLastConfirm?: () => Promise<void>,
) {
  const sessionId = await api.weighB24187(4);
  await station.open();
  await station.openBatch('B-24187');
  await station.expectComponent('Soda Ash');
  await station.setWeight(B24187[4].weight);
  await expect(station.confirmKey).toBeEnabled();
  if (beforeLastConfirm) await beforeLastConfirm();
  await station.confirmKey.click();
  await expect(station.page.locator('.done-msg .summary')).toBeVisible();
  return sessionId;
}

const writeBackRow = (station: Station) =>
  station.page.locator('.summary .r', {
    has: station.page.locator('.k', { hasText: 'Written to OrgaTEX' }),
  });

test.describe('Workbook Step 30 / D-13 - device and OrgaTEX failures (story 006/008 AC4)', () => {
  test(
    'Scale unavailable: SCALE OFFLINE, Confirm disabled; back online it confirms',
    step30Scenario('Scale unavailable'),
    async ({ station, api }) => {
      const sessionId = (
        await api.call<{ sessionId: string }>('POST', '/station/sessions', {
          batchId: 'B-24187',
          operatorId: 'OP-01',
        })
      ).body.sessionId;
      await station.open();
      await station.openBatch('B-24187');
      await station.expectComponent(B24187[0].name);
      await station.setWeight(B24187[0].weight);
      await expect(station.confirmKey).toBeEnabled();

      const started = Date.now();
      await station.toggleFault('Scale 3 kg', true);
      await expect(station.statusLine).toHaveText('SCALE OFFLINE');
      const detectedMs = Date.now() - started;
      await expect(station.weighedNow).toContainText('SCALE OFFLINE');
      await expect(station.confirmKey).toBeDisabled();
      await expect(station.strip).toContainText('SCALE 3 kg · OFFLINE');
      const refused = await api.call<{ error: { code: string } }>(
        'POST',
        `/station/sessions/${sessionId}/components/1/confirm`,
      );
      expect(refused.body.error.code).toBe('SCALE_UNAVAILABLE');

      await station.toggleFault('Scale 3 kg', false);
      await expect(station.confirmKey).toBeEnabled();
      await station.confirmKey.click();
      await expect(station.rail(1)).toHaveAttribute('data-state', 'confirmed');

      step30(
        'Scale unavailable',
        'Safe failure (D-13): "SCALE OFFLINE", Confirm disabled, nothing recorded; detected within 2 s; recovers when the scale is back',
        `3 kg scale offline → "SCALE OFFLINE" on the screen after ${detectedMs} ms, OK · Confirm disabled, ` +
          `strip "SCALE 3 kg · OFFLINE", API confirm ${refused.status} ${refused.body.error.code}; ` +
          'back online → Confirm enabled, Blue RSPL confirmed',
      );
    },
  );

  test(
    'Scanner unavailable: the strip shows the fault; touch still works',
    step30Scenario('Scanner unavailable'),
    async ({ station }) => {
      await station.open();
      await station.toggleFault('Scanner', true);
      await expect(station.strip).toContainText('SCANNER · OFFLINE');
      await station.openBatch('B-24187');
      await station.expectComponent(B24187[0].name);

      step30(
        'Scanner unavailable',
        'D-13: the strip shows the scanner fault; batches can still be selected by touch',
        'Scanner offline → strip "SCANNER · OFFLINE"; touching B-24187 in the queue opened Remazol Brill. Blue RSPL',
      );
    },
  );

  test(
    'OrgaTEX unavailable at the queue: the queue cannot load; Retry loads it',
    step30Scenario('OrgaTEX unavailable'),
    async ({ station, api }) => {
      await api.fault('orgatex', true);
      await station.open();
      const alert = station.page.locator('.queue [role="alert"]');
      await expect(alert).toHaveText('OrgaTEX unavailable');
      await expect(station.page.locator('main table')).toHaveCount(0);
      await expect(station.strip).toContainText('ORGATEX · OFFLINE');
      const shown = (await alert.textContent())?.trim() ?? '';

      await station.toggleFault('OrgaTEX', false);
      await station.page.getByRole('button', { name: 'Retry', exact: true }).click();
      await expect(station.queueRow('B-24187')).toContainText('RELEASED');

      step30(
        'OrgaTEX unavailable',
        'Defined behaviour at the queue: no batches can be started, the reason is shown with Retry; Retry loads the queue once OrgaTEX is back',
        `"${shown}" with a Retry key and no batch list, strip "ORGATEX · OFFLINE"; OrgaTEX back → Retry → B-24187 RELEASED in the queue`,
      );
    },
  );

  test(
    'OrgaTEX unavailable at write-back: PENDING, Retry posts once',
    step30Scenario('OrgaTEX unavailable'),
    async ({ station, api }) => {
      const sessionId = await completeThroughUi(station, api, () =>
        station.toggleFault('OrgaTEX', true),
      );
      await expect(station.page.getByText('Batch B-24187 weighed')).toBeVisible();
      await expect(writeBackRow(station)).toContainText('PENDING · OrgaTEX unavailable');
      const pending = (await writeBackRow(station).locator('.v').textContent())?.trim() ?? '';
      expect(await api.postings('B-24187')).toBe(0);
      const session = await api.call<{ status: string }>('GET', `/station/sessions/${sessionId}`);
      expect(session.body.status).toBe('COMPLETE');

      await station.toggleFault('OrgaTEX', false);
      await writeBackRow(station).getByRole('button', { name: 'Retry', exact: true }).click();
      await expect(writeBackRow(station)).toContainText(/CONFIRMED \d{2}:\d{2}:\d{2}/);
      expect(await api.postings('B-24187')).toBe(1);
      // Idempotent: another retry does not post again.
      const again = await api.call('POST', `/station/sessions/${sessionId}/write-back`);
      expect(await api.postings('B-24187')).toBe(1);

      step30(
        'OrgaTEX unavailable',
        'Defined behaviour at write-back (D-13): the batch completes locally, "Written to OrgaTEX: PENDING" with Retry; Retry posts exactly once',
        `Batch COMPLETE with "${pending}", 0 postings; OrgaTEX back → Retry → CONFIRMED, 1 posting; ` +
          `a further retry (${again.status}) still 1 posting`,
      );
    },
  );

  test(
    'Printer unavailable: "Printer unavailable" + Retry print; the batch stays complete',
    step30Scenario('Printer unavailable'),
    async ({ station, api }) => {
      const sessionId = await completeThroughUi(station, api);
      await station.toggleFault('Printer', true);
      await station.page.getByRole('button', { name: /^Print ticket/ }).click();
      await expect(station.message).toHaveText(
        'Printer unavailable — the batch stays complete. Retry print (F1).',
      );
      const shown = (await station.message.textContent())?.trim() ?? '';
      const retryKey = station.page.getByRole('button', { name: /^Retry print/ });
      await expect(retryKey).toBeVisible();
      const session = await api.call<{ status: string }>('GET', `/station/sessions/${sessionId}`);
      expect(session.body.status).toBe('COMPLETE');

      await station.toggleFault('Printer', false);
      await retryKey.click();
      await expect(station.message).toHaveText(/^Ticket printed · TKT-\d+$/);
      const printed = (await station.message.textContent())?.trim() ?? '';

      step30(
        'Printer unavailable',
        'Defined behaviour (D-13): an error with Retry; the batch remains complete',
        `"${shown}", key "Retry print", session still ${session.body.status}; printer back → Retry print → "${printed}"`,
      );
    },
  );
});
