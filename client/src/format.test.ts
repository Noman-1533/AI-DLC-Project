import { describe, expect, it } from 'vitest';
import { formatMg, formatWeight, hhmm, parseToMg } from './format';

describe('formatMg / formatWeight (story 003 AC4: g with 1 decimal, kg with 3)', () => {
  it.each([
    [94000, 'g', '94.0'],
    [93500, 'g', '93.5'],
    [94600, 'g', '94.6'],
    [1240000, 'g', '1240.0'],
    [1653333, 'g', '1653.3'],
    [0, 'g', '0.0'],
    [24000000, 'kg', '24.000'],
    [120000, 'kg', '0.120'],
    [1850000, 'kg', '1.850'],
    [9600000, 'kg', '9.600'],
  ])('%i mg in %s → %s', (mg, uom, text) => {
    expect(formatMg(mg, uom)).toBe(text);
  });

  it('rounds half away from zero on the last digit', () => {
    expect(formatMg(93450, 'g')).toBe('93.5');
    expect(formatMg(93449, 'g')).toBe('93.4');
    expect(formatMg(-93450, 'g')).toBe('−93.5');
    expect(formatMg(23999500, 'kg')).toBe('24.000');
  });

  it('negatives use a true minus sign; a value that rounds to zero has no sign', () => {
    expect(formatMg(-214000, 'g')).toBe('−214.0');
    expect(formatMg(-40, 'g')).toBe('0.0');
  });

  it('formatWeight adds the unit; an unknown unit falls back to grams', () => {
    expect(formatWeight(94000, 'g')).toBe('94.0 g');
    expect(formatWeight(24000000, 'kg')).toBe('24.000 kg');
    expect(formatWeight(94000, 'lb')).toBe('94.0 g');
  });

  it('hhmm is station-local hours and minutes', () => {
    expect(hhmm(new Date(2026, 10, 10, 6, 5))).toBe('06:05');
  });
});

describe('parseToMg (the training panel inputs)', () => {
  it.each([
    ['93.4', 'g', 93400],
    ['93,5', 'g', 93500],
    ['94', 'g', 94000],
    [' 60.0 ', 'g', 60000],
    ['24', 'kg', 24000000],
    ['24.12', 'kg', 24120000],
    ['0.001', 'kg', 1000],
  ])('"%s" %s → %i mg', (text, uom, mg) => {
    expect(parseToMg(text, uom)).toBe(mg);
  });

  it.each([
    ['', 'g'],
    ['abc', 'g'],
    ['-1', 'g'],
    ['93.45', 'g'],
    ['24.0001', 'kg'],
    ['1e3', 'g'],
    ['1.2.3', 'g'],
  ])('"%s" in %s is refused (null)', (text, uom) => {
    expect(parseToMg(text, uom)).toBeNull();
  });
});
