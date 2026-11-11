import { useEffect, useRef, useState } from 'react';
import { getRecipe, getSession } from '../../api/station';
import type { SessionView } from '../../api/types';
import { useLiveWeight } from '../../hooks/useLiveWeight';
import { ActionKeys } from './ActionKeys';
import { ComponentHeader } from './ComponentHeader';
import { LiveDisplay } from './LiveDisplay';
import { RecipeRail } from './RecipeRail';

interface Props {
  session: SessionView;
  /** A re-read session (the active component moved on) goes back to the App. */
  onSession: (session: SessionView) => void;
}

/**
 * V2 "Weigh" (story 003, Workbook Steps 20-22). The live view is polled ~10 Hz; when the
 * server reports a different active component, the session is re-read so the header, the
 * scale badge and the polled scale follow (e.g. Yellow RGB on 3 kg → Sodium Sulphate on 32 kg).
 */
export function WeighView({ session, onSession }: Props) {
  const { live, errorCode } = useLiveWeight(session.sessionId);
  const [colours, setColours] = useState<ReadonlyMap<number, string>>(new Map());
  const refreshingFor = useRef<number | null>(null);

  // Swatch colours from the station recipe, once per batch (plan decision 2; grey if it fails).
  useEffect(() => {
    let cancelled = false;
    getRecipe(session.batchId).then(
      (recipe) => {
        if (!cancelled) setColours(new Map(recipe.items.map((i) => [i.seq, i.colour])));
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [session.batchId]);

  // Progression: the server's active component moved on → re-read the session once.
  // Checked on every live answer, so a failed re-read is retried on the next poll.
  useEffect(() => {
    const liveSeq = live?.activeSeq ?? null;
    if (liveSeq === null || liveSeq === session.activeSeq || refreshingFor.current === liveSeq) {
      return;
    }
    refreshingFor.current = liveSeq;
    getSession(session.sessionId).then(onSession, () => {
      refreshingFor.current = null;
    });
  }, [live, session.activeSeq, session.sessionId, onSession]);

  const active = session.components.find((c) => c.seq === session.activeSeq);

  return (
    <div className="stage">
      <RecipeRail session={session} colours={colours} />
      {active && (
        <section className="weigh" aria-label={active.name}>
          <ComponentHeader component={active} />
          <LiveDisplay component={active} live={live} liveErrorCode={errorCode} />
          <ActionKeys canConfirm={live?.evaluation.canConfirm ?? false} />
        </section>
      )}
    </div>
  );
}
