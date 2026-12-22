import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError } from '../../api/http';
import { getSupervisors } from '../../api/station';
import type { OverrideInput, Supervisor } from '../../api/types';
import { t } from '../../i18n/en';

/** What happened to a submit, as the parent reports it back. */
export type OverrideOutcome =
  | { kind: 'done' } // confirmed or closed by the parent: nothing more to do here
  | { kind: 'invalid-pin' }
  | { kind: 'error'; text: string };

interface Props {
  componentName: string;
  /** "Weighed 96.4 g · tolerance 93.5 – 94.5 g", from the server's live answer. */
  weightLine: string;
  busy: boolean;
  onSubmit: (input: OverrideInput) => Promise<OverrideOutcome>;
  onCancel: () => void;
}

const MAX_REASON = 200;

/**
 * The supervisor override dialog (story 006/005, FR-21, NFR-13). The PIN exists only in this
 * component's state: it is masked, cleared after every submit that does not close the dialog,
 * and gone when the dialog closes. It is never logged, stored or put in a message.
 */
export function OverrideDialog({ componentName, weightLine, busy, onSubmit, onCancel }: Props) {
  const [supervisors, setSupervisors] = useState<Supervisor[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [supervisorId, setSupervisorId] = useState('');
  const [pin, setPin] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const pinRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    getSupervisors().then(
      (list) => {
        if (cancelled) return;
        setSupervisors(list);
        setSupervisorId((list.find((s) => s.isDefault) ?? list[0])?.supervisorId ?? '');
      },
      (e: unknown) => {
        if (!cancelled) setLoadError(e instanceof ApiError ? e.code : 'UNKNOWN');
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (reason.trim() === '') return setError(t('override.reasonRequired'));
    if (!/^\d{4,12}$/.test(pin)) {
      setPin('');
      return setError(t('override.pinFormat'));
    }
    setError(null);
    const outcome = await onSubmit({ supervisorId, pin, reason: reason.trim() });
    if (outcome.kind === 'done') return;
    setPin(''); // never keep a PIN that was sent
    setError(outcome.kind === 'invalid-pin' ? t('override.invalidPin') : outcome.text);
    pinRef.current?.focus();
  };

  const single = supervisors?.length === 1 ? supervisors[0] : null;

  return (
    <div className="overlay">
      <form
        className="dialog override"
        role="dialog"
        aria-modal="true"
        aria-labelledby="override-title"
        onSubmit={(e) => void submit(e)}
        noValidate
      >
        <h2 id="override-title">{t('override.title', { name: componentName })}</h2>
        <p className="sm">{weightLine}</p>

        <label className="field">
          <span>{t('override.supervisor')}</span>
          {supervisors === null && !loadError && (
            <span className="sm">{t('override.loading')}</span>
          )}
          {loadError && (
            <span className="notice error" role="alert">
              {t('override.noSupervisors', { code: loadError })}
            </span>
          )}
          {single && <span className="v">{single.name}</span>}
          {supervisors && supervisors.length > 1 && (
            <select value={supervisorId} onChange={(e) => setSupervisorId(e.target.value)}>
              {supervisors.map((s) => (
                <option key={s.supervisorId} value={s.supervisorId}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
        </label>

        <label className="field">
          <span>{t('override.pin')}</span>
          <input
            ref={pinRef}
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={12}
            value={pin}
            onChange={(e) => setPin(e.target.value)}
          />
        </label>

        <label className="field">
          <span>
            {t('override.reason')}{' '}
            <span className="sm">{t('override.reasonCount', { n: reason.length })}</span>
          </span>
          <textarea
            rows={3}
            maxLength={MAX_REASON}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>

        <div className="override-error" role="alert">
          {error ?? ''}
        </div>

        <div className="notice-row">
          <button type="submit" className="key ok" disabled={busy || !supervisorId}>
            {t('override.confirm')}
          </button>
          <button type="button" className="key" disabled={busy} onClick={onCancel}>
            {t('override.cancel')}
          </button>
        </div>
      </form>
    </div>
  );
}
