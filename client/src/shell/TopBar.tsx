import type { Operator, SessionView } from '../api/types';
import { t } from '../i18n/en';

interface Props {
  stationId: string | null;
  operator: Operator | null;
  batch: SessionView['batch'] | null;
}

/** S2: brand and station, the open batch, the operator. */
export function TopBar({ stationId, operator, batch }: Props) {
  return (
    <header className="topbar">
      <span className="brandmark">
        <span className="n">{t('app.brand')}</span>
        {stationId && <span className="s">{stationId}</span>}
      </span>
      {batch && (
        <span className="crumb" data-testid="batch-crumb">
          {t('topbar.batch')} <b>{batch.batchId}</b> · {t('topbar.order')} <b>{batch.orderNo}</b> ·{' '}
          {t('topbar.machine')} <b>{batch.machine}</b>
        </span>
      )}
      <span className="spacer" />
      {operator && (
        <span className="op-chip" data-testid="operator-chip">
          <span className="dot" aria-hidden="true" />
          {t('topbar.operator')} <b>{operator.name}</b> · {operator.shift}
        </span>
      )}
    </header>
  );
}
