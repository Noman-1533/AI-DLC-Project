import { t } from '../../i18n/en';

/**
 * The V2 key row as drawn in the prototype (NFR-8: 62 px keys, F-key hints). Plan decision 3:
 * OK · Confirm is enabled exactly when the server says canConfirm (story 003 AC5); the key
 * behaviours (confirm, re-tare, quit, override) arrive in bolt 011.
 */
export function ActionKeys({ canConfirm }: { canConfirm: boolean }) {
  return (
    <div className="actions">
      <button type="button" className="key ok" disabled={!canConfirm}>
        {t('weigh.key.confirm')}
        <span className="fn">{t('weigh.key.f1')}</span>
      </button>
      <button type="button" className="key" disabled>
        {t('weigh.key.retare')}
        <span className="fn">{t('weigh.key.f2')}</span>
      </button>
      <button type="button" className="key ghost" disabled>
        {t('weigh.key.quit')}
        <span className="fn">{t('weigh.key.f4')}</span>
      </button>
      <button type="button" className="key ghost push-right" disabled>
        {t('weigh.key.override')}
      </button>
    </div>
  );
}
