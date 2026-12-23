import { describe, expect, it } from 'vitest';
import { elapsedText } from './elapsed';

describe('elapsedText (V3 "Elapsed", FR-16)', () => {
  it.each([
    [401_000, '6 min 41 s'], // the prototype's value
    [41_999, '41 s'],
    [0, '0 s'],
    [-5, '0 s'],
    [60_000, '1 min 0 s'],
    [3_725_000, '1 h 2 min 5 s'],
  ])('%i ms → %s', (ms, text) => {
    expect(elapsedText(ms)).toBe(text);
  });
});
