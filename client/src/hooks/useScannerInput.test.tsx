import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { wedgeScan } from '../__fixtures__/station';
import { useScannerInput, type ScannerOptions } from './useScannerInput';

function Probe({ onScan, options }: { onScan: (code: string) => void; options?: ScannerOptions }) {
  useScannerInput(onScan, options);
  return <input aria-label="text field" />;
}

const key = (k: string, target: EventTarget = window) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));

describe('useScannerInput (keyboard wedge, DB-3)', () => {
  let onScan: ReturnType<typeof vi.fn<(code: string) => void>>;

  beforeEach(() => {
    onScan = vi.fn<(code: string) => void>();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-10T07:00:00Z'));
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('a fast burst ending in Enter is one scan', () => {
    render(<Probe onScan={onScan} />);
    wedgeScan('B-24187');
    expect(onScan).toHaveBeenCalledExactlyOnceWith('B-24187');
  });

  it('keys up to 50 ms apart still count as the scanner', () => {
    render(<Probe onScan={onScan} />);
    for (const k of ['B', '-', '1', 'Enter']) {
      key(k);
      vi.advanceTimersByTime(50);
    }
    expect(onScan).toHaveBeenCalledWith('B-1');
  });

  it('human typing (gaps over 50 ms) is not a scan', () => {
    render(<Probe onScan={onScan} />);
    for (const k of ['B', '-', '2', '4', 'Enter']) {
      key(k);
      vi.advanceTimersByTime(120);
    }
    expect(onScan).not.toHaveBeenCalled();
  });

  it('a pause restarts the buffer: only the fast part after it is the code', () => {
    render(<Probe onScan={onScan} />);
    key('x');
    vi.advanceTimersByTime(500);
    wedgeScan('B-24188');
    expect(onScan).toHaveBeenCalledWith('B-24188');
  });

  it('bursts shorter than 3 characters, and a lone Enter, are ignored', () => {
    render(<Probe onScan={onScan} />);
    wedgeScan('AB');
    key('Enter');
    expect(onScan).not.toHaveBeenCalled();
  });

  it('modifier and function keys do not end up in the code', () => {
    render(<Probe onScan={onScan} />);
    for (const k of ['Shift', 'B', 'Shift', '-', '9', '9', 'Enter']) key(k);
    expect(onScan).toHaveBeenCalledWith('B-99');
  });

  it('keys typed into a text field are left alone', () => {
    const { getByLabelText } = render(<Probe onScan={onScan} />);
    wedgeScan('B-24187', getByLabelText('text field'));
    expect(onScan).not.toHaveBeenCalled();
  });

  it('does nothing while disabled, and stops listening on unmount', () => {
    const { unmount } = render(<Probe onScan={onScan} options={{ enabled: false }} />);
    wedgeScan('B-24187');
    unmount();
    render(<Probe onScan={onScan} />);
    cleanup();
    wedgeScan('B-24187');
    expect(onScan).not.toHaveBeenCalled();
  });
});
