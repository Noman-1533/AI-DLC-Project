import { useCallback, useEffect, useState } from 'react';
import { ApiError, NETWORK_UNREACHABLE } from '../api/http';
import { getQueue, getSession, startSession } from '../api/station';
import type { QueueItem, SessionView, StationQueue } from '../api/types';
import { hhmm } from '../format';
import { useScannerInput } from '../hooks/useScannerInput';
import { t, tKnown } from '../i18n/en';

type Load =
  { kind: 'loading' } | { kind: 'ready'; queue: StationQueue } | { kind: 'failed'; code: string };

interface Props {
  operatorId: string;
  /** Scanning is paused while another dialog (the operator picker) is open. */
  scannerEnabled: boolean;
  onStationId: (stationId: string) => void;
  onStarted: (session: SessionView) => void;
}

const codeOf = (e: unknown) => (e instanceof ApiError ? e.code : 'UNKNOWN');

function loadFailedText(code: string): string {
  if (code === 'ORGATEX_UNAVAILABLE') return t('error.ORGATEX_UNAVAILABLE');
  if (code === NETWORK_UNREACHABLE) return t('error.NETWORK_UNREACHABLE');
  return t('queue.loadFailed', { code });
}

/**
 * Story 006/006 edge case (bolt 016, plan decision 2): a batch whose write-back is still PENDING is
 * reopened on V3 so it can be retried. The 409 BATCH_ALREADY_WEIGHED names its session; a batch
 * already CONFIRMED keeps the "already weighed" message.
 */
async function reopenPending(e: unknown): Promise<SessionView | null> {
  if (!(e instanceof ApiError) || e.code !== 'BATCH_ALREADY_WEIGHED') return null;
  const sessionId = (e.details as { sessionId?: unknown } | undefined)?.sessionId;
  if (typeof sessionId !== 'string') return null;
  try {
    const session = await getSession(sessionId);
    return session.status === 'COMPLETE' && session.writeBack?.status === 'PENDING'
      ? session
      : null;
  } catch {
    return null;
  }
}

function startFailedText(code: string, batchId: string): string {
  return tKnown(`error.${code}`) ?? t('error.startFailed', { batchId, code });
}

/**
 * V1 "Select batch" (story 002, Workbook Step 19). The rows come from GET /api/station/batches;
 * a touch or a scan asks the server to start the batch, and the server decides.
 */
export function QueueView({ operatorId, scannerEnabled, onStationId, onStarted }: Props) {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [busyBatch, setBusyBatch] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getQueue().then(
      (queue) => {
        if (cancelled) return;
        setLoad({ kind: 'ready', queue });
        onStationId(queue.stationId);
      },
      (e: unknown) => {
        if (!cancelled) setLoad({ kind: 'failed', code: codeOf(e) }); // no stale rows are kept
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt, onStationId]);

  const retry = () => {
    setLoad({ kind: 'loading' });
    setAttempt((n) => n + 1);
  };

  const select = useCallback(
    async (batchId: string) => {
      if (busyBatch) return;
      setBusyBatch(batchId);
      setMessage(null);
      try {
        const session = await startSession(batchId, operatorId);
        onStarted(session);
      } catch (e) {
        const reopened = await reopenPending(e);
        if (reopened) {
          onStarted(reopened);
          return;
        }
        setMessage(startFailedText(codeOf(e), batchId));
        setBusyBatch(null);
      }
    },
    [busyBatch, operatorId, onStarted],
  );

  useScannerInput((code) => void select(code), { enabled: scannerEnabled && !busyBatch });

  return (
    <section className="queue" aria-label={t('queue.scanTitle')}>
      <div className="scan-prompt">
        <div className="beam" aria-hidden="true" />
        <div>
          <div className="big">{t('queue.scanTitle')}</div>
          <div className="sm">
            {t('queue.scanHint')}
            {load.kind === 'ready' &&
              ` ${t('queue.receivedAt', { time: hhmm(new Date(load.queue.receivedAt)) })}`}
          </div>
        </div>
      </div>

      {message && (
        <div className="notice error" role="alert">
          {message}
        </div>
      )}
      {busyBatch && (
        <div className="notice" role="status">
          {t('queue.starting', { batchId: busyBatch })}
        </div>
      )}

      {load.kind === 'loading' && (
        <div className="notice" role="status">
          {t('queue.loading')}
        </div>
      )}
      {load.kind === 'failed' && (
        <div className="notice-row">
          <div className="notice error" role="alert">
            {loadFailedText(load.code)}
          </div>
          <button type="button" className="key" onClick={retry}>
            {t('queue.retry')}
          </button>
        </div>
      )}
      {load.kind === 'ready' && load.queue.items.length === 0 && (
        <div className="notice" role="status">
          {t('queue.empty', { stationId: load.queue.stationId })}
        </div>
      )}
      {load.kind === 'ready' && load.queue.items.length > 0 && (
        <div className="table-wrap">
          <table className="q">
            <thead>
              <tr>
                <th>{t('queue.col.batch')}</th>
                <th>{t('queue.col.order')}</th>
                <th>{t('queue.col.machine')}</th>
                <th>{t('queue.col.fabric')}</th>
                <th>{t('queue.col.shade')}</th>
                <th>{t('queue.col.components')}</th>
                <th>{t('queue.col.status')}</th>
              </tr>
            </thead>
            <tbody>
              {load.queue.items.map((row) => (
                <QueueRow key={row.batchId} row={row} onTouch={() => void select(row.batchId)} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function QueueRow({ row, onTouch }: { row: QueueItem; onTouch: () => void }) {
  const open = row.isSelectable || row.isResumable;
  return (
    <tr className={open ? undefined : 'blocked'} data-batch={row.batchId} onClick={onTouch}>
      <td className="mono">{row.batchId}</td>
      <td className="mono">{row.orderNo}</td>
      <td className="mono">{row.machine}</td>
      <td>{row.fabric}</td>
      <td>{row.shade}</td>
      <td className="mono">{row.componentCount}</td>
      <td>
        <span className={row.status === 'WEIGHING' ? 'tag now' : 'tag'}>
          {tKnown(`status.${row.status}`) ?? row.status}
        </span>
      </td>
    </tr>
  );
}
