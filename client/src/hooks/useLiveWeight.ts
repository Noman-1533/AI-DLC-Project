import { useEffect, useState } from 'react';
import { ApiError } from '../api/http';
import { getLive } from '../api/station';
import type { LiveView } from '../api/types';

export interface LiveWeightState {
  /** The latest answer; null before the first one, while polling fails, and once all are done. */
  live: LiveView | null;
  /** Error code of the latest failed poll, null when the latest poll succeeded. */
  errorCode: string | null;
  /** The server reported every component CONFIRMED (activeSeq null, bolt 010). */
  allConfirmed: boolean;
}

const INITIAL: LiveWeightState = { live: null, errorCode: null, allConfirmed: false };

/**
 * Polls the active component's live evaluation (story 003, NFR-1: ~10 Hz, ≤ 200 ms lag).
 * Sequential: the next request starts `intervalMs` after the previous one settled, so a slow
 * answer delays the next poll and requests never pile up. Stops when the view unmounts, when
 * `enabled` is false, and once the server reports every component confirmed.
 */
export function useLiveWeight(
  sessionId: string,
  intervalMs = 100,
  enabled = true,
): LiveWeightState {
  const [state, setState] = useState<LiveWeightState>(INITIAL);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      try {
        const answer = await getLive(sessionId);
        if (cancelled) return;
        if (answer.activeSeq === null) {
          setState({ live: null, errorCode: null, allConfirmed: true });
          return; // nothing more to read
        }
        setState({ live: answer, errorCode: null, allConfirmed: false });
      } catch (e) {
        if (!cancelled)
          setState({
            live: null,
            errorCode: e instanceof ApiError ? e.code : 'UNKNOWN',
            allConfirmed: false,
          });
      }
      if (!cancelled) timer = setTimeout(() => void poll(), intervalMs);
    };
    void poll();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [sessionId, intervalMs, enabled]);

  return enabled ? state : INITIAL;
}
