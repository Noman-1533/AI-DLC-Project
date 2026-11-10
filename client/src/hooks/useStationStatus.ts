import { useEffect, useState } from 'react';
import { getStationStatus } from '../api/station';
import type { StationStatus } from '../api/types';

export interface StationStatusState {
  /** Latest answer; null until the first one or while the server is unreachable. */
  status: StationStatus | null;
  /** null until the first poll finishes. */
  reachable: boolean | null;
}

/**
 * Polls GET /api/station/status (story 001 AC3). One request at a time: the next
 * poll is scheduled when the previous one has settled.
 */
export function useStationStatus(intervalMs = 1000): StationStatusState {
  const [state, setState] = useState<StationStatusState>({ status: null, reachable: null });

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      try {
        const status = await getStationStatus();
        if (!cancelled) setState({ status, reachable: true });
      } catch {
        if (!cancelled) setState({ status: null, reachable: false });
      }
      if (!cancelled) timer = setTimeout(() => void poll(), intervalMs);
    };
    void poll();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [intervalMs]);

  return state;
}
