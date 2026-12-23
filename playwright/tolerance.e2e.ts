import { expect, step30, step30Scenario, test, type Station, type StationApi } from './fixtures';

/** Blue RSPL and Red RB confirmed through the API; the UI resumes on Yellow RGB (94.0 g ± 0.5). */
async function atYellowRgb(station: Station, api: StationApi): Promise<string> {
  const sessionId = await api.weighB24187(2);
  await station.open();
  await station.openBatch('B-24187');
  await station.expectComponent('Remazol Yellow RGB');
  return sessionId;
}

/** Sets a weight and reads what the screen shows: zone, status line, Confirm. */
async function tryWeight(station: Station, weight: string, shown = weight) {
  await station.setWeight(weight, shown);
  return {
    zone: await station.statusLine.getAttribute('data-zone'),
    status: (await station.statusLine.textContent())?.trim() ?? '',
    enabled: await station.confirmKey.isEnabled(),
  };
}

test.describe('Workbook Step 30 - tolerance band of Yellow RGB (story 006/008 AC2)', () => {
  test(
    'Under tolerance: 93.4 g cannot be confirmed; 93.5 and 94.0 g can',
    step30Scenario('Under tolerance'),
    async ({ station, api }) => {
      const sessionId = await atYellowRgb(station, api);

      const under = await tryWeight(station, '93.4');
      // Just below the band the screen's zone is "near" (still dispensing).
      expect(under).toEqual({ zone: 'near', status: 'DISPENSE — 0.6 g REMAINING', enabled: false });
      await expect(station.confirmKey).toBeDisabled();
      // The server refuses it too, whatever the UI does.
      const refused = await api.call<{ error: { code: string } }>(
        'POST',
        `/station/sessions/${sessionId}/components/3/confirm`,
      );
      expect(refused.body.error.code).toBe('OUT_OF_TOLERANCE');

      const atMin = await tryWeight(station, '93.5');
      expect(atMin).toMatchObject({
        zone: 'ok',
        status: 'WITHIN TOLERANCE — PRESS OK TO CONFIRM',
        enabled: true,
      });
      const atTarget = await tryWeight(station, '94.0');
      expect(atTarget).toMatchObject({ zone: 'ok', enabled: true });

      step30(
        'Under tolerance',
        'Cannot confirm: below 93.5 g (94.0 g − 0.5 g) Confirm is disabled and the server refuses',
        `93.4 g → "${under.status}", OK · Confirm disabled, API confirm ${refused.status} ${refused.body.error.code}; ` +
          `93.5 g and 94.0 g → "${atMin.status}", Confirm enabled`,
      );
    },
  );

  test(
    'Over tolerance: 94.6 g cannot be confirmed; 94.5 g can',
    step30Scenario('Over tolerance'),
    async ({ station, api }) => {
      const sessionId = await atYellowRgb(station, api);

      const atMax = await tryWeight(station, '94.5');
      expect(atMax).toMatchObject({ zone: 'ok', enabled: true });

      const over = await tryWeight(station, '94.6');
      expect(over).toEqual({
        zone: 'over',
        status: 'OVER TOLERANCE — SURPLUS +0.6 g',
        enabled: false,
      });
      await expect(station.page.getByRole('region', { name: 'What you can do:' })).toBeVisible();
      const refused = await api.call<{ error: { code: string } }>(
        'POST',
        `/station/sessions/${sessionId}/components/3/confirm`,
      );
      expect(refused.body.error.code).toBe('OUT_OF_TOLERANCE');

      step30(
        'Over tolerance',
        'Cannot confirm: above 94.5 g (94.0 g + 0.5 g) Confirm is disabled and the server refuses',
        `94.5 g → Confirm enabled; 94.6 g → "${over.status}", the surplus panel, OK · Confirm disabled, ` +
          `API confirm ${refused.status} ${refused.body.error.code}`,
      );
    },
  );

  test(
    'Invalid weight: a reading outside the scale range cannot be confirmed',
    step30Scenario('Invalid weight'),
    async ({ station, api }) => {
      const sessionId = await atYellowRgb(station, api);

      // The scale reports at most its capacity (3000.0 g) and flags the reading as over capacity.
      const invalid = await tryWeight(station, '3100.0', '3000.0');
      expect(invalid).toMatchObject({ status: 'READING OUT OF RANGE', enabled: false });
      const refused = await api.call<{ error: { code: string } }>(
        'POST',
        `/station/sessions/${sessionId}/components/3/confirm`,
      );
      expect(refused.body.error.code).toBe('OUT_OF_RANGE');
      const session = await api.call<{ components: { seq: number; state: string }[] }>(
        'GET',
        `/station/sessions/${sessionId}`,
      );
      expect(session.body.components.find((c) => c.seq === 3)?.state).toBe('ACTIVE');

      step30(
        'Invalid weight',
        'Cannot confirm a reading outside the scale range (plan decision 6); the component stays open',
        `3100.0 g on the 3 kg scale (shown at its 3000.0 g capacity) → "${invalid.status}", OK · Confirm disabled, API confirm ` +
          `${refused.status} ${refused.body.error.code}; Yellow RGB still ACTIVE`,
      );
    },
  );
});
