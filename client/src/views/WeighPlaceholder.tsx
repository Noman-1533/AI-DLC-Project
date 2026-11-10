import type { SessionView } from '../api/types';
import { t } from '../i18n/en';

/** V2 placeholder: proves selection opened the session. The Weigh screen is bolt 009. */
export function WeighPlaceholder({
  session,
  onBack,
}: {
  session: SessionView;
  onBack: () => void;
}) {
  const active = session.components.find((c) => c.seq === session.activeSeq);
  return (
    <section className="weigh" aria-label={t('weigh.title', session.batch)}>
      <h2>{t('weigh.title', session.batch)}</h2>
      <div className="meta">{session.isResume ? t('weigh.resumed') : t('weigh.started')}</div>
      {active && (
        <div className="meta">
          {t('weigh.active', { seq: active.seq, name: active.name, scale: active.scale.label })}
        </div>
      )}
      <div className="notice">{t('weigh.placeholder')}</div>
      <button type="button" className="key" onClick={onBack}>
        {t('weigh.back')}
      </button>
    </section>
  );
}
