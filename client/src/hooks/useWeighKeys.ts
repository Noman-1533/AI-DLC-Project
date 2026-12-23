import { useEffect, useRef } from 'react';

/** F-key handlers; a missing (undefined) handler means that key is currently not allowed. */
export interface WeighKeyHandlers {
  F1?: () => void;
  F2?: () => void;
  /** Next batch on V3 (bolt 016). */
  F3?: () => void;
  F4?: () => void;
}

const BOUND = new Set(['F1', 'F2', 'F3', 'F4']);

/**
 * F1 OK · Confirm, F2 Re-tare, F4 Quit (NFR-11, story 006/004); on V3 F1 Print and F3 Next batch
 * (story 006/006). Bound on the window only while
 * the calling view is mounted and `enabled` (no dialog open). The browser's own action for these
 * keys (F1 opens help) is always suppressed on V2, and a held key does not repeat the action.
 */
export function useWeighKeys(handlers: WeighKeyHandlers, enabled = true): void {
  const ref = useRef(handlers);
  useEffect(() => {
    ref.current = handlers;
  }, [handlers]);

  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!BOUND.has(e.key)) return;
      e.preventDefault();
      if (e.repeat) return;
      ref.current[e.key as keyof WeighKeyHandlers]?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled]);
}
