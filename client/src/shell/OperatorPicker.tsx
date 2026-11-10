import { useEffect, useState } from 'react';
import { ApiError } from '../api/http';
import { getOperators } from '../api/station';
import type { Operator } from '../api/types';
import { t } from '../i18n/en';

type Load =
  { kind: 'loading' } | { kind: 'ready'; operators: Operator[] } | { kind: 'failed'; code: string };

/** Start-up dialog: the operators come from the API, the default one preselected (story 001 AC4). */
export function OperatorPicker({ onChosen }: { onChosen: (operator: Operator) => void }) {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [chosenId, setChosenId] = useState<string | null>(null);

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getOperators().then(
      (operators) => {
        if (cancelled) return;
        setLoad({ kind: 'ready', operators });
        setChosenId(operators.find((o) => o.isDefault)?.operatorId ?? null);
      },
      (e: unknown) => {
        if (!cancelled)
          setLoad({ kind: 'failed', code: e instanceof ApiError ? e.code : 'UNKNOWN' });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const retry = () => {
    setLoad({ kind: 'loading' });
    setAttempt((n) => n + 1);
  };

  const chosen =
    load.kind === 'ready' ? load.operators.find((o) => o.operatorId === chosenId) : undefined;

  return (
    <div className="overlay">
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="operator-title">
        <h2 id="operator-title">{t('operator.title')}</h2>
        <p className="sm">{t('operator.hint')}</p>
        {load.kind === 'loading' && <p className="sm">{t('operator.loading')}</p>}
        {load.kind === 'failed' && (
          <div className="notice-row">
            <span className="notice error" role="alert">
              {t('operator.loadFailed', { code: load.code })}
            </span>
            <button type="button" className="key" onClick={retry}>
              {t('operator.retry')}
            </button>
          </div>
        )}
        {load.kind === 'ready' &&
          load.operators.map((o) => (
            <button
              key={o.operatorId}
              type="button"
              className="key choice"
              aria-pressed={o.operatorId === chosenId}
              onClick={() => setChosenId(o.operatorId)}
            >
              {o.name} · {o.shift}
              {o.isDefault && <span className="fn">{t('operator.default')}</span>}
            </button>
          ))}
        {load.kind === 'ready' && (
          <button
            type="button"
            className="key ok"
            disabled={!chosen}
            onClick={() => chosen && onChosen(chosen)}
          >
            {t('operator.continue')}
          </button>
        )}
      </div>
    </div>
  );
}
