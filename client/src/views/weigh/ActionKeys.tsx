import { t } from '../../i18n/en';

interface Props {
  /** The server's verdict (story 003 AC5): OK · Confirm is enabled exactly when it is true… */
  canConfirm: boolean;
  /** …and no command is in flight (story 004 technical note: no double submit). */
  busy: boolean;
  onConfirm: () => void;
  onRetare: () => void;
  onQuit: () => void;
  /** The server's `overrideAvailable` (bolt 012): out of tolerance and nothing else blocking. */
  overrideAvailable: boolean;
  onOverride: () => void;
}

/**
 * The V2 key row as drawn in the prototype (NFR-8: 62 px keys, F-key hints; NFR-11: F1 / F2 / F4
 * are bound by useWeighKeys). Supervisor override is offered only when the server says an
 * override applies (story 006/005 AC3); otherwise it stays visible but disabled (plan decision 2).
 */
export function ActionKeys({
  canConfirm,
  busy,
  onConfirm,
  onRetare,
  onQuit,
  overrideAvailable,
  onOverride,
}: Props) {
  return (
    <div className="actions">
      <button type="button" className="key ok" disabled={!canConfirm || busy} onClick={onConfirm}>
        {t('weigh.key.confirm')}
        <span className="fn">{t('weigh.key.f1')}</span>
      </button>
      <button type="button" className="key" disabled={busy} onClick={onRetare}>
        {t('weigh.key.retare')}
        <span className="fn">{t('weigh.key.f2')}</span>
      </button>
      <button type="button" className="key ghost" disabled={busy} onClick={onQuit}>
        {t('weigh.key.quit')}
        <span className="fn">{t('weigh.key.f4')}</span>
      </button>
      <button
        type="button"
        className="key ghost push-right"
        disabled={!overrideAvailable || busy}
        onClick={onOverride}
      >
        {t('weigh.key.override')}
      </button>
    </div>
  );
}
