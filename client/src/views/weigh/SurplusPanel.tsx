import type { Evaluation } from '../../api/types';
import { formatMg } from '../../format';
import { t } from '../../i18n/en';

/**
 * The overshoot panel (story 006/005, ADR-005). Shown only while the SERVER's zone is OVER: the
 * surplus as the server computed it (mg and tenths of a percent) and the recovery options it
 * lists. The prototype's recalculation table is deliberately not reproduced (no recalculation).
 */
export function SurplusPanel({ evaluation, uom }: { evaluation: Evaluation; uom: string }) {
  if (evaluation.zone !== 'OVER') return null;
  const pct = (evaluation.surplusPctTenths / 10).toFixed(1);
  return (
    <div className="surplus" role="region" aria-label={t('weigh.surplus.options')}>
      <span className="h">
        {t('weigh.surplus.heading', { surplus: formatMg(evaluation.surplusMg, uom), uom, pct })}
      </span>
      {evaluation.recoveryActions.length > 0 && (
        <>
          <span className="sm">{t('weigh.surplus.options')}</span>
          <ul className="recovery">
            {evaluation.recoveryActions.map((a) => (
              <li key={a}>{t(`weigh.recovery.${a}`)}</li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
