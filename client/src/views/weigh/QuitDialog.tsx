import { useEffect } from 'react';
import { t } from '../../i18n/en';

interface Props {
  componentName: string;
  busy: boolean;
  onYes: () => void;
  onNo: () => void;
}

/**
 * The Quit confirmation (story 006/004 AC4; plan decision 3). The prototype has none, so it reuses
 * the operator picker's dialog style. Escape means No; "No" has the focus, so Enter keeps weighing.
 */
export function QuitDialog({ componentName, busy, onYes, onNo }: Props) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onNo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onNo]);

  return (
    <div className="overlay">
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="quit-title">
        <h2 id="quit-title">{t('weigh.quit.title', { name: componentName })}</h2>
        <p className="sm">{t('weigh.quit.body')}</p>
        <div className="notice-row">
          <button type="button" className="key ok" disabled={busy} onClick={onYes}>
            {t('weigh.quit.yes')}
          </button>
          {/* The safe choice gets the focus. */}
          <button type="button" className="key" disabled={busy} onClick={onNo} autoFocus>
            {t('weigh.quit.no')}
          </button>
        </div>
      </div>
    </div>
  );
}
