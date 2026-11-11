import { useEffect, useState } from 'react';
import { ApiError } from '../api/http';
import { getLive } from '../api/station';
import type { LiveView } from '../api/types';

export interface LiveWeightState {
  /** The latest answer; null before the first one and while polling fails. */
  live: LiveView | null;
  /** Error code of the latest failed poll, null when the latest poll succeeded. */
  errorCode: string | null;
}

/**
 * Polls the active component's live evaluation (story 003, NFR-1: ~10 Hz, ≤ 200 ms lag).
 * Sequential: the next request starts `intervalMs` after the previous one settled, so a slow
 * answer delays the next poll and requests never pile up. Stops when the view unmounts.
 */
export function useLiveWeight(sessionId: string, intervalMs = 100): LiveWeightState {
  const [state, setState] = useState<LiveWeightState>({ live: null, errorCode: null });

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      try {
        const live = await getLive(sessionId);
        if (!cancelled) setState({ live, errorCode: null });
      } catch (e) {
        if (!cancelled)
          setState({ live: null, errorCode: e instanceof ApiError ? e.code : 'UNKNOWN' });
      }
      if (!cancelled) timer = setTimeout(() => void poll(), intervalMs);
    };
    void poll();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [sessionId, intervalMs]);

  return state;
}
