import type { DeviceKey, StationStatus } from '../api/types';
import { useClock } from '../hooks/useClock';
import { t, type StringKey } from '../i18n/en';
import { hhmmss } from '../format';

const DEVICES: { key: DeviceKey; label: StringKey; isScale: boolean }[] = [
  { key: 'scale3kg', label: 'strip.scale3kg', isScale: true },
  { key: 'scale32kg', label: 'strip.scale32kg', isScale: true },
  { key: 'scanner', label: 'strip.scanner', isScale: false },
  { key: 'printer', label: 'strip.printer', isScale: false },
  { key: 'orgatex', label: 'strip.orgatex', isScale: false },
];

type DotState = 'up' | 'down' | 'unknown';

function stateText(state: DotState, isScale: boolean): string | null {
  if (state === 'down') return t('strip.offline');
  if (state === 'unknown') return t('strip.unknown');
  return isScale ? t('strip.ready') : null;
}

/** S3: one dot per device from GET /api/station/status, the language marker and the clock. */
export function StatusStrip({ status }: { status: StationStatus | null }) {
  const now = useClock();
  return (
    <footer className="strip" aria-label="Station status">
      {DEVICES.map(({ key, label, isScale }) => {
        const device = status?.[key];
        const state: DotState = !device ? 'unknown' : device.state === 'online' ? 'up' : 'down';
        const suffix = stateText(state, isScale);
        return (
          <span
            key={key}
            className={`stat${state === 'down' ? ' down' : ''}`}
            data-device={key}
            data-state={state}
            title={device?.errorCode ?? undefined}
          >
            <span className={`dot ${state}`} aria-hidden="true" />
            {t(label)}
            {suffix ? ` · ${suffix}` : ''}
          </span>
        );
      })}
      <span className="spacer" />
      <span className="stat">{t('strip.language')}</span>
      <span className="stat" aria-label="Clock">
        {hhmmss(now)}
      </span>
    </footer>
  );
}
