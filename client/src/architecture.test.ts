import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(__dirname);

function sources(dir = SRC): { path: string; code: string }[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === '__fixtures__' ? [] : sources(full);
    if (!/\.(ts|tsx)$/.test(entry.name) || /\.test\.(ts|tsx)$/.test(entry.name)) return [];
    return [{ path: relative(SRC, full).split(sep).join('/'), code: readFileSync(full, 'utf8') }];
  });
}

describe('client architecture (unit 006)', () => {
  const files = sources();

  it('finds the client sources', () => {
    expect(files.map((f) => f.path)).toEqual(
      expect.arrayContaining(['App.tsx', 'api/http.ts', 'views/QueueView.tsx']),
    );
  });

  it('only client/src/api calls fetch (story 001 AC5)', () => {
    const offenders = files
      .filter((f) => !f.path.startsWith('api/') && /\bfetch\s*\(/.test(f.code))
      .map((f) => f.path);
    expect(offenders).toEqual([]);
  });

  it('no production module imports the test fixtures', () => {
    expect(files.filter((f) => f.code.includes('__fixtures__')).map((f) => f.path)).toEqual([]);
  });

  it('the training controls /api/_sim live only in api/sim.ts (story 007 AC7)', () => {
    expect(files.filter((f) => /['"`]\/_sim/.test(f.code)).map((f) => f.path)).toEqual([
      'api/sim.ts',
    ]);
  });

  it('only the training panel imports api/sim: the HMI never drives the dummies', () => {
    const importers = files
      .filter((f) => /from '[./]*\/?(api\/)?sim'/.test(f.code) || f.code.includes("api/sim'"))
      .map((f) => f.path);
    expect(importers.every((p) => p.startsWith('features/simulation/'))).toBe(true);
    expect(importers).toContain('features/simulation/SimulationPanel.tsx');
  });

  it('no tolerance or zone rule in the UI: limits and zones only come from the server', () => {
    const rule = /(targetMg|weightMg)\s*[-+]\s*\w*toleranceMg|['"]UNDER['"]\s*:|zoneOf\(/;
    expect(files.filter((f) => rule.test(f.code)).map((f) => f.path)).toEqual([]);
  });

  it('holds no scenario data: batch ids, orders, machines, dyestuff codes come from the API (Rule 5)', () => {
    const scenario = /B-2418\d|B-2419\d|SO-99\d\d|JET-0\d|WINCH-0\d|DYE-\d{4}|Teal 4C|R\. Karim/;
    expect(files.filter((f) => scenario.test(f.code)).map((f) => f.path)).toEqual([]);
  });

  it('operator-facing text lives in i18n/en.ts: no quoted words between JSX tags', () => {
    const literalText = /(?<!=)>\s*[A-Za-z][A-Za-z ,.'!?]{2,}\s*</; // JSX text, not `=> T<`
    const offenders = files
      .filter((f) => f.path.endsWith('.tsx') && literalText.test(f.code))
      .map((f) => f.path);
    expect(offenders).toEqual([]);
  });
});
