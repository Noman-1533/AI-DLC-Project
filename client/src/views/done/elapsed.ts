import { t } from '../../i18n/en';

/** V3 "Elapsed" (FR-16): whole seconds as "41 s", "6 min 41 s" or "1 h 2 min 5 s". */
export function elapsedText(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return t('elapsed.hms', { h, m, s });
  if (m > 0) return t('elapsed.ms', { m, s });
  return t('elapsed.s', { s });
}
