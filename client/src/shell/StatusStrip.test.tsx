import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ALL_ONLINE } from '../__fixtures__/station';
import type { DeviceKey, StationStatus } from '../api/types';
import { StatusStrip } from './StatusStrip';

const KEYS: DeviceKey[] = ['scale3kg', 'scale32kg', 'scanner', 'printer', 'orgatex'];
const CODES: Record<DeviceKey, string> = {
  scale3kg: 'SCALE_UNAVAILABLE',
  scale32kg: 'SCALE_UNAVAILABLE',
  scanner: 'SCANNER_UNAVAILABLE',
  printer: 'PRINTER_UNAVAILABLE',
  orgatex: 'ORGATEX_UNAVAILABLE',
};

const stat = (key: DeviceKey) =>
  screen.getByLabelText('Station status').querySelector(`[data-device="${key}"]`) as HTMLElement;

describe('StatusStrip (story 001 AC3, S3)', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('all healthy: five green dots with the prototype labels', () => {
    render(<StatusStrip status={ALL_ONLINE} />);
    expect(KEYS.map((k) => [stat(k).textContent, stat(k).dataset.state])).toEqual([
      ['SCALE 3 kg · READY', 'up'],
      ['SCALE 32 kg · READY', 'up'],
      ['SCANNER', 'up'],
      ['PRINTER', 'up'],
      ['ORGATEX', 'up'],
    ]);
  });

  it.each(KEYS)(
    'a fault on %s → only that dot red, OFFLINE, its error code as the tooltip',
    (key) => {
      const status: StationStatus = {
        ...ALL_ONLINE,
        [key]: { state: 'offline', errorCode: CODES[key], checkedAt: ALL_ONLINE[key].checkedAt },
      };
      render(<StatusStrip status={status} />);
      expect(stat(key).dataset.state).toBe('down');
      expect(stat(key).textContent).toMatch(/· OFFLINE$/);
      expect(stat(key).title).toBe(CODES[key]);
      expect(KEYS.filter((k) => stat(k).dataset.state === 'down')).toEqual([key]);
    },
  );

  it('several faults at once are all shown', () => {
    const off = { state: 'offline' as const, errorCode: 'X', checkedAt: '' };
    render(<StatusStrip status={{ ...ALL_ONLINE, scale32kg: off, orgatex: off }} />);
    expect(KEYS.filter((k) => stat(k).dataset.state === 'down')).toEqual(['scale32kg', 'orgatex']);
  });

  it('no status (server unreachable or not answered yet) → all grey UNKNOWN', () => {
    render(<StatusStrip status={null} />);
    expect(KEYS.map((k) => stat(k).dataset.state)).toEqual(Array(5).fill('unknown'));
    expect(stat('printer').textContent).toBe('PRINTER · UNKNOWN');
  });

  it('shows the language marker and the real station clock, ticking', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 10, 7, 47, 3));
    render(<StatusStrip status={ALL_ONLINE} />);
    expect(screen.getByText('EN')).toBeTruthy();
    expect(screen.getByLabelText('Clock').textContent).toBe('07:47:03');
  });
});
