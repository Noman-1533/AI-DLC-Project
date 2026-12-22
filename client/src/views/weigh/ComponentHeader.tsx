import type { SessionComponent, Verification } from '../../api/types';
import { formatWeight } from '../../format';
import { t } from '../../i18n/en';

interface Props {
  component: SessionComponent;
  /** The server's latest verification of this component (live view, else the session view). */
  verification: Verification;
}

/**
 * Component name, its code / lot / container / tare, the "✓ verified" badge after a matching scan
 * (story 006/004 AC5), and the automatically selected scale.
 */
export function ComponentHeader({ component, verification }: Props) {
  const meta =
    component.containerId === null
      ? t('weigh.metaNoContainer', { code: component.dyestuffCode, lot: component.lotNo })
      : t('weigh.meta', {
          code: component.dyestuffCode,
          lot: component.lotNo,
          container: component.containerId,
          tare: formatWeight(component.tareMg ?? 0, component.scale.uom),
        });
  return (
    <div className="weigh-head">
      <div className="who">
        <h2 className="nm">
          {component.name}
          {verification.state === 'VERIFIED' && (
            <span className="verified" data-testid="verified">
              {t('weigh.verified')}
            </span>
          )}
        </h2>
        <span className="meta">{meta}</span>
      </div>
      <div className="scale-badge" data-scale={component.scale.scaleId}>
        <span className="k">{t('weigh.scaleSelected')}</span>
        <span className="v">{component.scale.label}</span>
        <span className="auto">{t('weigh.automatic')}</span>
      </div>
    </div>
  );
}
