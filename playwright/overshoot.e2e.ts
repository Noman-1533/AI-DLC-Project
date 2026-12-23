import { E2E_SUPERVISOR, expect, test, type Station, type StationApi } from './fixtures';

async function atYellowRgbOvershot(station: Station, api: StationApi): Promise<string> {
  const sessionId = await api.weighB24187(2);
  await station.open();
  await station.openBatch('B-24187');
  await station.expectComponent('Remazol Yellow RGB');
  await station.setWeight('96.4');
  return sessionId;
}

test.describe('Overshoot on Yellow RGB (story 006/008 AC3, ADR-005)', () => {
  test('the surplus panel appears at 96.4 g; removing 2.4 g recovers into the band', async ({
    station,
    api,
  }) => {
    await atYellowRgbOvershot(station, api);
    const panel = station.page.getByRole('region', { name: 'What you can do:' });
    await expect(panel).toContainText('Surplus +2.4 g (+2.6%) — over tolerance');
    await expect(station.statusLine).toHaveText('OVER TOLERANCE — SURPLUS +2.4 g');
    await expect(station.confirmKey).toBeDisabled();

    // Recovery by removal (the weight eases down to 94.0 g).
    await station.page.locator('#sim-remove').fill('2.4');
    await station.simButton('Remove').click();
    await expect(station.weighedNow).toContainText('94.0');
    await expect(panel).toBeHidden();
    await expect(station.confirmKey).toBeEnabled();
    await station.confirmKey.click();
    await expect(station.rail(3)).toHaveAttribute('data-state', 'confirmed');
    await expect(station.rail(3)).toContainText('✓ 94.0');
  });

  test('Supervisor override with the PIN and a reason records OVERRIDDEN', async ({
    station,
    api,
    supervisorPin,
  }) => {
    const sessionId = await atYellowRgbOvershot(station, api);
    const page = station.page;
    await page.getByRole('button', { name: 'Supervisor override' }).click();

    const dialog = page.getByRole('dialog', { name: /Supervisor override — Remazol Yellow RGB/ });
    await expect(dialog).toBeVisible();
    await expect(station.statusLine).toHaveText('OVERRIDE REQUESTED — AWAITING SUPERVISOR');
    await dialog.locator('select').selectOption(E2E_SUPERVISOR.supervisorId);
    await dialog.locator('input[type="password"]').fill(supervisorPin);
    await dialog.locator('textarea').fill('Re-dye batch, agreed with the dyer');
    await dialog.getByRole('button', { name: 'Confirm override' }).click();

    await expect(dialog).toBeHidden();
    await expect(station.rail(3)).toHaveAttribute('data-overridden', 'true');
    await expect(station.rail(3)).toContainText('✓ 96.4 · OVR');
    await station.expectComponent('Sodium Sulphate');

    const session = await api.call<{ components: { seq: number; result: string | null }[] }>(
      'GET',
      `/station/sessions/${sessionId}`,
    );
    expect(session.body.components.find((c) => c.seq === 3)?.result).toBe('OVERRIDDEN');
    // NFR-13: the PIN is nowhere on the page.
    expect(await page.content()).not.toContain(supervisorPin);
  });
});
