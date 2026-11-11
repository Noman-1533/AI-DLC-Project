const pad = (n: number) => String(n).padStart(2, '0');

/** Station-local time as hh:mm. */
export function hhmm(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Station-local time as hh:mm:ss (the strip clock). */
export function hhmmss(date: Date): string {
  return `${hhmm(date)}:${pad(date.getSeconds())}`;
}

/** Display precision per unit (story 003 AC4): g with 1 decimal, kg with 3. */
const UNITS: Record<string, { mgPerUnit: number; decimals: number }> = {
  g: { mgPerUnit: 1_000, decimals: 1 },
  kg: { mgPerUnit: 1_000_000, decimals: 3 },
};

const unitOf = (uom: string) => UNITS[uom] ?? UNITS.g;

/**
 * Integer milligrams → display number in the scale's unit, rounded half away from zero, in
 * integer arithmetic (no floating-point drift). Negatives get a true minus sign ("−214.0").
 * This is display conversion only (NFR-6); every rule is decided on integer mg by the server.
 */
export function formatMg(mg: number, uom: string): string {
  const { mgPerUnit, decimals } = unitOf(uom);
  const step = mgPerUnit / 10 ** decimals; // mg per last displayed digit
  const units = Math.round(Math.abs(mg) / step); // safe: |mg| / step stays an exact-enough ratio
  const whole = Math.floor(units / 10 ** decimals);
  const frac = String(units % 10 ** decimals).padStart(decimals, '0');
  const sign = mg < 0 && units !== 0 ? '−' : '';
  return `${sign}${whole}.${frac}`;
}

/** formatMg plus the unit, e.g. "94.0 g", "24.000 kg". */
export function formatWeight(mg: number, uom: string): string {
  return `${formatMg(mg, uom)} ${uom in UNITS ? uom : 'g'}`;
}

/**
 * A weight typed in the scale's unit ("93.4", "24,12") → integer mg, or null if it is not a
 * number with at most the unit's decimals. Used only by the training panel's inputs.
 */
export function parseToMg(text: string, uom: string): number | null {
  const { mgPerUnit, decimals } = unitOf(uom);
  const match = /^\s*(\d+)(?:[.,](\d+))?\s*$/.exec(text);
  if (!match) return null;
  const [, whole, frac = ''] = match;
  if (frac.length > decimals) return null;
  const step = mgPerUnit / 10 ** decimals;
  return (Number(whole) * 10 ** decimals + Number(frac.padEnd(decimals, '0'))) * step;
}
