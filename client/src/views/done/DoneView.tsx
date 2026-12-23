import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError } from '../../api/http';
import { getSummary, getTicket, printTicket, retryWriteBack } from '../../api/station';
import type { CompletionView, SessionView, TicketView, WriteBackView } from '../../api/types';
import { formatMg, hhmmss } from '../../format';
import { useWeighKeys } from '../../hooks/useWeighKeys';
import { t, tKnown } from '../../i18n/en';
import { elapsedText } from './elapsed';
import { TicketPreview } from './TicketPreview';

interface Props {
  /** The COMPLETE session. */
  session: SessionView;
  /** The completion from the last confirm answer (bolt 014); null → read from the summary route. */
  completion: CompletionView | null;
  /** Next batch (F3): back to the queue. */
  onNext: () => void;
}

const codeOf = (e: unknown) => (e instanceof ApiError ? e.code : 'UNKNOWN');

type Load<T> = { kind: 'loading' } | { kind: 'failed'; code: string } | { kind: 'ready'; value: T };

/** The outcome of the last print, shown under the keys. */
type PrintMessage =
  | { kind: 'printed'; ticketId: string; reprint: boolean }
  | { kind: 'unavailable' }
  | { kind: 'failed'; code: string };

/**
 * V3 "Confirm & print" (story 006/006; prototype L567-616; Workbook Steps 26-27). Every value comes
 * from the API: the summary and write-back (bolt 014), the composed ticket and its barcode (bolt
 * 015). A printer or OrgaTEX failure is shown with a Retry and never changes the completed batch.
 */
export function DoneView({ session, completion, onNext }: Props) {
  const sessionId = session.sessionId;
  const [summary, setSummary] = useState<Load<CompletionView>>(
    completion ? { kind: 'ready', value: completion } : { kind: 'loading' },
  );
  const [writeBack, setWriteBack] = useState<WriteBackView | null>(completion?.writeBack ?? null);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [ticket, setTicket] = useState<Load<TicketView>>({ kind: 'loading' });
  const [printMessage, setPrintMessage] = useState<PrintMessage | null>(null);
  const [busy, setBusy] = useState<'print' | 'retry' | null>(null);
  const busyRef = useRef(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (completion && attempt === 0) return;
    let live = true;
    getSummary(sessionId).then(
      (value) => {
        if (!live) return;
        setSummary({ kind: 'ready', value });
        setWriteBack(value.writeBack);
      },
      (e: unknown) => live && setSummary({ kind: 'failed', code: codeOf(e) }),
    );
    return () => {
      live = false;
    };
  }, [sessionId, completion, attempt]);

  useEffect(() => {
    let live = true;
    getTicket(sessionId).then(
      (value) => live && setTicket({ kind: 'ready', value }),
      (e: unknown) => live && setTicket({ kind: 'failed', code: codeOf(e) }),
    );
    return () => {
      live = false;
    };
  }, [sessionId, attempt]);

  /** One command at a time (no double submit); F3 stays available. */
  const exclusive = useCallback(async (kind: 'print' | 'retry', action: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(kind);
    try {
      await action();
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  }, []);

  const onPrint = useCallback(() => {
    void exclusive('print', async () => {
      try {
        const result = await printTicket(sessionId);
        setTicket({ kind: 'ready', value: result.ticket });
        setPrintMessage({ kind: 'printed', ticketId: result.ticketId, reprint: result.reprint });
      } catch (e) {
        setPrintMessage(
          e instanceof ApiError && e.code === 'PRINTER_UNAVAILABLE'
            ? { kind: 'unavailable' }
            : { kind: 'failed', code: codeOf(e) },
        );
      }
    });
  }, [exclusive, sessionId]);

  const onRetry = useCallback(() => {
    void exclusive('retry', async () => {
      setRetryError(null);
      try {
        setWriteBack(await retryWriteBack(sessionId));
      } catch (e) {
        setRetryError(codeOf(e));
      }
    });
  }, [exclusive, sessionId]);

  useWeighKeys(
    useMemo(
      () => ({ F1: busy || ticket.kind !== 'ready' ? undefined : onPrint, F3: onNext }),
      [busy, ticket.kind, onPrint, onNext],
    ),
  );

  if (summary.kind !== 'ready') {
    return (
      <div className="done-stage">
        <section className="done-msg" aria-label={t('done.title', { batchId: session.batchId })}>
          <span className="h">{t('done.title', { batchId: session.batchId })}</span>
          {summary.kind === 'loading' ? (
            <p className="note" role="status">
              {t('done.loading')}
            </p>
          ) : (
            <>
              <p className="note" role="alert">
                {t('done.loadFailed', { code: summary.code })}
              </p>
              <div className="actions">
                <button type="button" className="key" onClick={() => setAttempt((n) => n + 1)}>
                  {t('done.reload')}
                </button>
                <NextKey onNext={onNext} />
              </div>
            </>
          )}
        </section>
      </div>
    );
  }

  const s = summary.value.summary;
  const wb = writeBack ?? summary.value.writeBack;
  const printed = ticket.kind === 'ready' && ticket.value.printed.count > 0;
  const printLabel =
    printMessage?.kind === 'unavailable'
      ? t('done.key.retryPrint')
      : printed
        ? t('done.key.reprint')
        : t('done.key.print');

  return (
    <div className="done-stage">
      <section className="done-msg" aria-label={t('done.title', { batchId: session.batchId })}>
        <span className="h">{t('done.title', { batchId: session.batchId })}</span>
        <div className="summary">
          <Row k={t('done.k.components')}>
            {t('done.v.components', { weighed: s.componentsWeighed, total: s.componentCount })}
          </Row>
          <Row k={t('done.k.tolerance')} good={s.allWithinTolerance}>
            {s.allWithinTolerance ? t('done.v.yes') : t('done.v.no')}
          </Row>
          <Row k={t('done.k.total')}>{`${formatMg(s.totalDispensedMg, 'kg')} kg`}</Row>
          <Row k={t('done.k.elapsed')}>{elapsedText(s.elapsedMs)}</Row>
          <Row k={t('done.k.operator')}>{s.operator.name}</Row>
          <div className="r">
            <span className="k">{t('done.k.orgatex')}</span>
            {wb.status === 'CONFIRMED' ? (
              <span className="v good">
                {t('done.v.confirmed', {
                  time: wb.confirmedAt ? hhmmss(new Date(wb.confirmedAt)) : '',
                })}
              </span>
            ) : (
              <span className="wb">
                <span className="v warn">
                  {wb.lastErrorCode
                    ? t('done.v.pendingReason', {
                        reason: tKnown(`error.${wb.lastErrorCode}`) ?? wb.lastErrorCode,
                      })
                    : t('done.v.pending')}
                </span>
                <button
                  type="button"
                  className="key small"
                  disabled={busy !== null}
                  onClick={onRetry}
                >
                  {t('done.retry')}
                </button>
              </span>
            )}
          </div>
        </div>
        {retryError && (
          <p className="note" role="alert">
            {t('done.retryFailed', { code: retryError })}
          </p>
        )}
        <p className="note">
          {wb.status === 'CONFIRMED'
            ? t('done.note.confirmed', { machine: session.batch.machine })
            : t('done.note.pending')}
        </p>
        <div className="actions">
          <button
            type="button"
            className="key ok"
            disabled={busy !== null || ticket.kind !== 'ready'}
            onClick={onPrint}
          >
            {printLabel}
            <span className="fn">{t('done.key.f1')}</span>
          </button>
          <NextKey onNext={onNext} />
        </div>
        <PrintStatus message={printMessage} />
      </section>
      <div>
        {ticket.kind === 'ready' ? (
          <TicketPreview ticket={ticket.value} />
        ) : (
          <p className="ticket-state" role={ticket.kind === 'failed' ? 'alert' : 'status'}>
            {ticket.kind === 'loading'
              ? t('done.ticket.loading')
              : t('done.ticket.failed', { code: ticket.code })}
          </p>
        )}
      </div>
    </div>
  );
}

function Row({ k, good, children }: { k: string; good?: boolean; children: string }) {
  return (
    <div className="r">
      <span className="k">{k}</span>
      <span className={good ? 'v good' : 'v'}>{children}</span>
    </div>
  );
}

function NextKey({ onNext }: { onNext: () => void }) {
  return (
    <button type="button" className="key" onClick={onNext}>
      {t('done.key.next')}
      <span className="fn">{t('done.key.f3')}</span>
    </button>
  );
}

function PrintStatus({ message }: { message: PrintMessage | null }) {
  if (!message) return <div className="weigh-msg" />;
  if (message.kind === 'printed') {
    const key = message.reprint ? 'done.msg.reprinted' : 'done.msg.printed';
    return (
      <div className="weigh-msg info" role="status">
        {t(key, { ticketId: message.ticketId })}
      </div>
    );
  }
  return (
    <div className="weigh-msg error" role="alert">
      {message.kind === 'unavailable'
        ? t('done.msg.printerUnavailable')
        : t('done.msg.printFailed', { code: message.code })}
    </div>
  );
}
