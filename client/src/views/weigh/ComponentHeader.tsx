import type { SessionComponent } from '../../api/types';
import { formatWeight } from '../../format';
import { t } from '../../i18n/en';

/** Component name, its code / lot / container / tare, and the automatically selected scale. */
export function ComponentHeader({ component }: { component: SessionComponent }) {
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
        <h2 className="nm">{component.name}</h2>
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
