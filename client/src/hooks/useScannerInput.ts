import { useEffect, useRef } from 'react';

export interface ScannerOptions {
  enabled?: boolean;
  /** A wedge scanner types each character within this many ms of the previous one. */
  maxGapMs?: number;
  /** Shorter bursts ending in Enter are ignored. */
  minLength?: number;
}

function isTextField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    target.isContentEditable
  );
}

/**
 * Keyboard-wedge scanner listener (DB-3), shared by every screen. A scan is a burst of
 * keystrokes, each within `maxGapMs` of the previous, ending in Enter; slower typing is
 * not a scan. Keys typed into a text field are left alone.
 */
export function useScannerInput(
  onScan: (code: string) => void,
  { enabled = true, maxGapMs = 50, minLength = 3 }: ScannerOptions = {},
): void {
  const onScanRef = useRef(onScan);
  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    if (!enabled) return;
    let buffer = '';
    let last = 0;

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTextField(e.target)) return;
      const now = Date.now();
      const fast = buffer.length > 0 && now - last <= maxGapMs;
      last = now;
      if (e.key === 'Enter') {
        const code = fast ? buffer : '';
        buffer = '';
        if (code.length >= minLength) {
          e.preventDefault();
          onScanRef.current(code);
        }
        return;
      }
      if (e.key.length !== 1) return; // Shift, arrows, F-keys …
      buffer = fast ? buffer + e.key : e.key;
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled, maxGapMs, minLength]);
}
