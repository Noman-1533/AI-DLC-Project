import { validateEnv } from './app-config';

const BASE = { DATABASE_URL: 'postgresql://x' };

describe('validateEnv: weighing session settings (bolt 007, NFR-15)', () => {
  it('defaults: scale threshold 2 000 000 mg, status check timeout 1 500 ms', () => {
    expect(validateEnv(BASE)).toMatchObject({
      SCALE_THRESHOLD_MG: 2_000_000,
      STATION_STATUS_TIMEOUT_MS: 1_500,
    });
  });

  it('takes both from the environment, so the threshold changes without a code change', () => {
    expect(
      validateEnv({ ...BASE, SCALE_THRESHOLD_MG: '1500000', STATION_STATUS_TIMEOUT_MS: '800' }),
    ).toMatchObject({ SCALE_THRESHOLD_MG: 1_500_000, STATION_STATUS_TIMEOUT_MS: 800 });
  });

  it.each(['0', '-1', '2000.5', 'two kg'])(
    'refuses SCALE_THRESHOLD_MG=%s at boot (integer mg only)',
    (value) => {
      expect(() => validateEnv({ ...BASE, SCALE_THRESHOLD_MG: value })).toThrow(
        'SCALE_THRESHOLD_MG must be a positive integer',
      );
    },
  );

  it('refuses a non-positive STATION_STATUS_TIMEOUT_MS', () => {
    expect(() => validateEnv({ ...BASE, STATION_STATUS_TIMEOUT_MS: '0' })).toThrow(
      'STATION_STATUS_TIMEOUT_MS must be a positive integer',
    );
  });
});

describe('validateEnv: REQUIRE_DYESTUFF_SCAN (bolt 010, D-09)', () => {
  it('defaults to false: scanning is optional', () => {
    expect(validateEnv(BASE).REQUIRE_DYESTUFF_SCAN).toBe(false);
  });

  it.each([
    ['true', true],
    [' TRUE ', true],
    ['false', false],
    ['False', false],
  ])('accepts %j as %s', (value, expected) => {
    expect(validateEnv({ ...BASE, REQUIRE_DYESTUFF_SCAN: value }).REQUIRE_DYESTUFF_SCAN).toBe(
      expected,
    );
  });

  it.each(['yes', '1', '', 'on'])('refuses %j at boot (true or false only)', (value) => {
    expect(() => validateEnv({ ...BASE, REQUIRE_DYESTUFF_SCAN: value })).toThrow(
      'REQUIRE_DYESTUFF_SCAN must be true or false',
    );
  });
});
