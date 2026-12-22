import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError } from '../../api/http';
import { confirm, getRecipe, getSession, quit, retare, verifyScan } from '../../api/station';
import type { SessionView } from '../../api/types';
import { formatMg } from '../../format';
import { useLiveWeight } from '../../hooks/useLiveWeight';
import { useScannerInput } from '../../hooks/useScannerInput';
import { useWeighKeys } from '../../hooks/useWeighKeys';
import { t } from '../../i18n/en';
import { ActionKeys } from './ActionKeys';
import { ComponentHeader } from './ComponentHeader';
import { LiveDisplay } from './LiveDisplay';
import { QuitDialog } from './QuitDialog';
import { RecipeRail } from './RecipeRail';

interface Props {
  session: SessionView;
  /** A new or re-read session (confirm, progression) goes back to the App. */
  onSession: (session: SessionView) => void;
  /** Back to V1: after a quit, or from the "all components weighed" panel. */
  onLeave: () => void;
}

/** The result of the last action, shown under the keys (plan decision 4). */
interface Message {
  text: string;
  kind: 'info' | 'error';
  /** The component it belongs to: it is shown only while that component is active. */
  seq: number | null;
}

/**
 * V2 "Weigh" (stories 006/003 and 006/004, Workbook Steps 20-23 and 25). The live view is polled
 * ~10 Hz and drives the readout and the OK key. The keys (and F1 / F2 / F4) call the session API;
 * the server decides everything, and every refusal it gives is shown as a message. When the
 * active component moves on, the session is re-read so the header, badge and polled scale follow.
 */
export function WeighView({ session, onSession, onLeave }: Props) {
  const active = session.components.find((c) => c.seq === session.activeSeq) ?? null;
  const {
    live: polled,
    errorCode,
    allConfirmed,
  } = useLiveWeight(session.sessionId, 100, active !== null);
  // A live answer about a previous component must not drive this one (e.g. its canConfirm).
  const live = polled && active && polled.activeSeq === active.seq ? polled : null;

  const [colours, setColours] = useState<ReadonlyMap<number, string>>(new Map());
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [quitOpen, setQuitOpen] = useState(false);
  /** Plan decision 1: the next component is on the scale just used, so it needs F2 first. */
  const [retareHintFor, setRetareHintFor] = useState<number | null>(null);
  const refreshingFor = useRef<number | null>(null);

  // Swatch colours from the station recipe, for sessions without their own (bolt 009 decision 2).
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

  const reread = useCallback(
    () =>
      getSession(session.sessionId).then((fresh) => {
        onSession(fresh);
        return fresh;
      }),
    [session.sessionId, onSession],
  );

  // Progression: the server's active component moved FORWARD (sequence only moves forward), or
  // every component is confirmed → re-read the session once. Checked on every live answer, so a
  // failed re-read is retried on the next poll.
  useEffect(() => {
    if (session.activeSeq === null) return;
    const target = allConfirmed ? 0 : (polled?.activeSeq ?? null);
    if (target === null || (target !== 0 && target <= session.activeSeq)) return;
    if (refreshingFor.current === target) return;
    refreshingFor.current = target;
    reread().catch(() => {
      refreshingFor.current = null;
    });
  }, [polled, allConfirmed, session.activeSeq, reread]);

  /** Runs one command at a time (story technical note: no double submit). */
  const run = useCallback(
    async (seq: number, action: () => Promise<void>) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      setMessage(null);
      try {
        await action();
      } catch (e) {
        setMessage(await refusal(e, seq, reread));
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [reread],
  );

  const canConfirm = (live?.evaluation.canConfirm ?? false) && !quitOpen;

  const onConfirm = useCallback(() => {
    if (!active) return;
    void run(active.seq, async () => {
      const result = await confirm(session.sessionId, active.seq);
      refreshingFor.current = result.session.activeSeq ?? 0;
      onSession(result.session);
      const next = result.session.components.find((c) => c.seq === result.session.activeSeq);
      const tare = result.nextTare;
      const sameScale = next !== undefined && next.scale.scaleId === active.scale.scaleId;
      setRetareHintFor(sameScale ? next.seq : null);
      if (tare && !tare.ok) {
        setMessage({
          kind: 'error',
          text: t('weigh.msg.tareFailed', { code: tare.errorCode ?? 'UNKNOWN' }),
          seq: result.session.activeSeq,
        });
      } else if (sameScale) {
        setMessage(null); // the F2 hint is shown instead: it is what the operator must do next
      } else {
        setMessage({
          kind: 'info',
          seq: result.session.activeSeq,
          text: t('weigh.msg.confirmed', {
            name: active.name,
            weight: formatMg(result.record.actualMg, active.scale.uom),
            uom: active.scale.uom,
          }),
        });
      }
    });
  }, [active, run, session.sessionId, onSession]);

  const onRetare = useCallback(() => {
    if (!active) return;
    void run(active.seq, async () => {
      await retare(session.sessionId, active.seq);
      setRetareHintFor(null);
      setMessage({ kind: 'info', text: t('weigh.msg.retared'), seq: active.seq });
    });
  }, [active, run, session.sessionId]);

  const onQuitYes = useCallback(() => {
    if (!active) return;
    void run(active.seq, async () => {
      await quit(session.sessionId, active.seq);
      setQuitOpen(false);
      onLeave();
    });
  }, [active, run, session.sessionId, onLeave]);
  const onQuitNo = useCallback(() => setQuitOpen(false), []);

  const onScan = useCallback(
    (code: string) => {
      if (!active) return;
      void run(active.seq, async () => {
        const result = await verifyScan(session.sessionId, active.seq, code);
        if (result.outcome === 'VERIFIED') {
          const text = t('weigh.msg.verified', { code: result.scannedCode });
          setMessage({ kind: 'info', text, seq: active.seq });
        } else if (result.outcome === 'MISMATCH') {
          const text = t('weigh.msg.mismatch', { expected: result.expectedCode });
          setMessage({ kind: 'error', text, seq: active.seq });
        } else {
          setMessage({ kind: 'info', text: t('weigh.msg.notDyestuff'), seq: active.seq });
        }
      });
    },
    [active, run, session.sessionId],
  );

  const keysEnabled = active !== null && !quitOpen;
  useScannerInput(onScan, { enabled: keysEnabled });
  useWeighKeys(
    useMemo(
      () => ({
        F1: canConfirm && !busy ? onConfirm : undefined,
        F2: !busy ? onRetare : undefined,
        F4: !busy ? () => setQuitOpen(true) : undefined,
      }),
      [canConfirm, busy, onConfirm, onRetare],
    ),
    keysEnabled,
  );

  if (!active) {
    return (
      <div className="stage">
        <RecipeRail session={session} colours={colours} />
        <section className="weigh done-panel" aria-label={t('weigh.done.title')}>
          <h2 className="nm">{t('weigh.done.title')}</h2>
          <p className="sm">
            {t('weigh.done.body', { total: session.components.length, batchId: session.batchId })}
          </p>
          <div className="actions">
            <button type="button" className="key" onClick={onLeave}>
              {t('weigh.done.back')}
            </button>
          </div>
        </section>
      </div>
    );
  }

  const verification = live?.verification ?? active.verification;
  // The persistent notes when there is no newer message: a wrong dyestuff, then the F2 hint.
  const current = message?.seq === active.seq ? message : null;
  const shown: Message | null =
    current ??
    (verification.state === 'MISMATCH'
      ? {
          kind: 'error',
          text: t('weigh.msg.mismatch', { expected: active.dyestuffCode }),
          seq: active.seq,
        }
      : retareHintFor === active.seq
        ? { kind: 'info', text: t('weigh.msg.placeContainer'), seq: active.seq }
        : null);

  return (
    <div className="stage">
      <RecipeRail session={session} colours={colours} />
      <section className="weigh" aria-label={active.name}>
        <ComponentHeader component={active} verification={verification} />
        <LiveDisplay component={active} live={live} liveErrorCode={errorCode} />
        <ActionKeys
          canConfirm={canConfirm}
          busy={busy}
          onConfirm={onConfirm}
          onRetare={onRetare}
          onQuit={() => setQuitOpen(true)}
        />
        <div
          className={`weigh-msg ${shown?.kind ?? ''}`}
          role={shown?.kind === 'error' ? 'alert' : undefined}
          aria-live="polite"
          data-testid="weigh-msg"
        >
          {shown?.text ?? ''}
        </div>
      </section>
      {quitOpen && (
        <QuitDialog componentName={active.name} busy={busy} onYes={onQuitYes} onNo={onQuitNo} />
      )}
    </div>
  );
}

/**
 * A refused command → the message to show for component `seq` (story edge case: "Out of
 * tolerance"). The screen keeps rendering the server's live evaluation.
 */
async function refusal(
  e: unknown,
  seq: number,
  reread: () => Promise<SessionView>,
): Promise<Message> {
  const error = (text: string): Message => ({ kind: 'error', text, seq });
  if (!(e instanceof ApiError)) return error(t('weigh.msg.failed', { code: 'UNKNOWN' }));
  const details = (e.details ?? {}) as { verification?: string; expectedCode?: string };
  switch (e.code) {
    case 'OUT_OF_TOLERANCE':
      return error(t('weigh.msg.outOfTolerance'));
    case 'OUT_OF_RANGE':
      return error(t('weigh.msg.outOfRange'));
    case 'CONTAINER_MISSING':
      return error(t('weigh.msg.noContainer'));
    case 'SCALE_UNAVAILABLE':
    case 'SCALE_NOT_FOUND':
      return error(t('weigh.msg.scaleOffline'));
    case 'IDENTITY_NOT_VERIFIED':
      return error(
        details.verification === 'MISMATCH'
          ? t('weigh.msg.mismatch', { expected: details.expectedCode ?? '' })
          : t('weigh.msg.scanRequired'),
      );
    case 'ALREADY_CONFIRMED':
    case 'OUT_OF_SEQUENCE': {
      // The server is further on (another tab, a double tap): follow it.
      const fresh = await reread().catch(() => null);
      return { kind: 'info', text: t('weigh.msg.moved'), seq: fresh ? fresh.activeSeq : seq };
    }
    default:
      return error(t('weigh.msg.failed', { code: e.code }));
  }
}
