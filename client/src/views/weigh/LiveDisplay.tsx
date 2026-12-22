import type { LiveView, SessionComponent } from '../../api/types';
import { formatMg } from '../../format';
import { t } from '../../i18n/en';

interface Props {
  component: SessionComponent;
  live: LiveView | null;
  liveErrorCode: string | null;
}

/** Position on the bar as a percentage of the server's bar maximum (display only). */
const pct = (mg: number, barMaxMg: number) =>
  barMaxMg > 0 ? Math.min(100, Math.max(0, (mg / barMaxMg) * 100)) : 0;

/** Colour key for the zone the server decided; "offline" when there is no reading. */
function zoneKey(live: LiveView | null): string {
  if (!live?.scale.online || !live.reading) return 'offline';
  return live.evaluation.zone?.toLowerCase() ?? 'offline';
}

function statusText(live: LiveView | null, liveErrorCode: string | null, uom: string): string {
  if (!live) return liveErrorCode ? t('weigh.status.liveFailed', { code: liveErrorCode }) : '';
  const e = live.evaluation;
  if (live.overrideRequest) return t('weigh.status.overrideRequested'); // story 006/005 AC4
  if (!live.scale.online || e.blockedBy === 'SCALE_OFFLINE') return t('weigh.status.offline');
  if (e.blockedBy === 'OUT_OF_RANGE') return t('weigh.status.outOfRange');
  if (e.blockedBy === 'CONTAINER_MISSING') return t('weigh.status.noContainer');
  if (e.blockedBy === 'IDENTITY_MISMATCH') return t('weigh.status.identityMismatch');
  if (e.blockedBy === 'IDENTITY_NOT_VERIFIED') return t('weigh.status.identityRequired');
  if (e.zone === 'OVER')
    return t('weigh.status.over', { surplus: formatMg(e.surplusMg, uom), uom });
  if (e.zone === 'OK') return t('weigh.status.ok');
  return t('weigh.status.dispense', { remaining: formatMg(e.remainingMg, uom), uom });
}

/**
 * The readout tiles, the bar with tolerance band and target line, its caption and the status
 * line (story 003). Everything shown is the server's evaluation; the UI converts mg to the
 * scale's unit and places values on the bar, nothing else.
 */
export function LiveDisplay({ component, live, liveErrorCode }: Props) {
  const uom = live?.scale.uom ?? component.scale.uom;
  const e = live?.evaluation;
  const zone = zoneKey(live);
  const weighing = live?.scale.online && live.reading;
  const barMaxMg = e?.barMaxMg ?? 0;
  // The band limits come from the server (session view and evaluation), never computed here.
  const { minMg, maxMg } = component;
  const bandLeft = pct(e?.minMg ?? minMg, barMaxMg);
  const bandRight = pct(e?.maxMg ?? maxMg, barMaxMg);
  const fill = pct(e?.fillMg ?? 0, barMaxMg);

  return (
    <>
      <div className="readout">
        <div className="cell live" data-zone={zone} data-testid="weighed-now">
          <span className="k">{t('weigh.weighedNow')}</span>
          {weighing ? (
            <span className="v">
              {formatMg(live.reading?.weightMg ?? 0, uom)} <span className="u">{uom}</span>
            </span>
          ) : (
            <span className="v offline">
              {live || !liveErrorCode ? t('weigh.scaleOffline') : t('weigh.noLiveData')}
            </span>
          )}
        </div>
        <div className="cell" data-testid="still-to-weigh">
          <span className="k">{t('weigh.stillToWeigh')}</span>
          <span className="v">
            {formatMg(e?.remainingMg ?? component.targetMg, uom)} <span className="u">{uom}</span>
          </span>
        </div>
        <div className="cell" data-testid="target">
          <span className="k">{t('weigh.target')}</span>
          <span className="v">
            {formatMg(component.targetMg, uom)} <span className="u">{uom}</span>
          </span>
        </div>
      </div>

      <div className="bar-block">
        <div
          className="bar"
          data-zone={zone}
          role="progressbar"
          aria-label={t('weigh.progressLabel')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(fill)}
        >
          <div className="fill" style={{ width: `${fill}%` }} />
          <div
            className="band"
            style={{ left: `${bandLeft}%`, width: `${Math.max(0.6, bandRight - bandLeft)}%` }}
          />
          <div className="target-line" style={{ left: `${pct(component.targetMg, barMaxMg)}%` }} />
        </div>
        <div className="bar-caption" data-testid="bar-caption">
          <span>0</span>
          <span>
            {t('weigh.tolerance', {
              tolerance: formatMg(component.toleranceMg, uom),
              uom,
              min: formatMg(minMg, uom),
              max: formatMg(maxMg, uom),
            })}
          </span>
          <span>{barMaxMg > 0 ? `${formatMg(barMaxMg, uom)} ${uom}` : ''}</span>
        </div>
        <div className="status-line" data-zone={zone} role="status">
          {statusText(live, liveErrorCode, uom)}
        </div>
      </div>
    </>
  );
}
