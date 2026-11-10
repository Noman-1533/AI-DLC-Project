const pad = (n: number) => String(n).padStart(2, '0');

/** Station-local time as hh:mm. */
export function hhmm(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Station-local time as hh:mm:ss (the strip clock). */
export function hhmmss(date: Date): string {
  return `${hhmm(date)}:${pad(date.getSeconds())}`;
}
