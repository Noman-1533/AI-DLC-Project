import { useEffect, useState } from 'react';
import { ApiError } from '../../api/http';
import {
  SIM_DEVICES,
  simDispense,
  simGetFaults,
  simOvershoot,
  simRemove,
  simReset,
  simScan,
  simSetFault,
  simSetWeight,
} from '../../api/sim';
import type { SessionView, SimDevice, SimFaults } from '../../api/types';
import { formatWeight, parseToMg } from '../../format';
import { t, type StringKey } from '../../i18n/en';

const HIDDEN_KEY = 'weighingms.simPanel.hidden';
const DECIMALS: Record<string, number> = { g: 1, kg: 3 };

function readHidden(): boolean {
  try {
    return localStorage.getItem(HIDDEN_KEY) === 'true';
  } catch {
    return false;
  }
}

function writeHidden(hidden: boolean): void {
  try {
    localStorage.setItem(HIDDEN_KEY, String(hidden));
  } catch {
    // Not remembered: the panel shows again after a reload.
  }
}

/** Types the scanner's keystrokes into the page, as a keyboard-wedge scanner does (DB-3). */
function typeIntoPage(keystrokes: string): void {
  for (const ch of keystrokes) {
    const key = ch === '\n' ? 'Enter' : ch;
    window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  }
}

const codeOf = (e: unknown) => (e instanceof ApiError ? e.code : 'UNKNOWN');

type Message = { kind: 'ok' | 'error'; text: string } | null;

interface Props {
  /** The open session, if any: the scale controls act on its active component's scale. */
  session: SessionView | null;
  /** Leaves V2 until Quit exists (bolt 011; plan decision 3). */
  onBackToQueue: () => void;
}

/**
 * TRAINING SIMULATION (story 007, DB-7): drives the dummy devices through /api/_sim. It sits
 * outside the device frame and is the only client code that calls the training controls.
 */
export function SimulationPanel({ session, onBackToQueue }: Props) {
  const [hidden, setHidden] = useState(readHidden);
  const [faults, setFaults] = useState<SimFaults | null>(null);
  const [faultsAttempt, setFaultsAttempt] = useState(0);
  const [weightText, setWeightText] = useState('');
  const [removeText, setRemoveText] = useState('');
  const [scanCode, setScanCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);

  useEffect(() => {
    if (hidden) return;
    let cancelled = false;
    simGetFaults().then(
      (f) => {
        if (!cancelled) setFaults(f);
      },
      (e: unknown) => {
        if (!cancelled)
          setMessage({ kind: 'error', text: t('sim.faultsUnknown', { code: codeOf(e) }) });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [hidden, faultsAttempt]);

  const active = session?.components.find((c) => c.seq === session.activeSeq) ?? null;
  const uom = active?.scale.uom ?? 'g';

  const run = async (label: StringKey, action: () => Promise<unknown>) => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      setMessage({ kind: 'ok', text: t('sim.done', { action: t(label) }) });
    } catch (e) {
      setMessage({ kind: 'error', text: t('sim.failed', { action: t(label), code: codeOf(e) }) });
    } finally {
      setBusy(false);
    }
  };

  const withWeight = (text: string, label: StringKey, send: (mg: number) => Promise<unknown>) => {
    const mg = parseToMg(text, uom);
    if (mg === null) {
      setMessage({
        kind: 'error',
        text: t('sim.badNumber', { uom, decimals: DECIMALS[uom] ?? 1 }),
      });
      return;
    }
    void run(label, () => send(mg));
  };

  const toggleFault = (device: SimDevice) => {
    if (!faults) return;
    const down = !faults[device];
    void run(`sim.device.${device}`, async () => {
      await simSetFault(device, down);
      setFaults({ ...faults, [device]: down });
    });
  };

  if (hidden) {
    return (
      <div className="sim-show">
        <button
          type="button"
          className="sim-btn"
          onClick={() => {
            writeHidden(false);
            setHidden(false);
          }}
        >
          {t('sim.show')}
        </button>
      </div>
    );
  }

  return (
    <section className="sim-panel" aria-labelledby="sim-title">
      <div className="sim-head">
        <h2 id="sim-title">{t('sim.title')}</h2>
        <span className="sm">{t('sim.subtitle')}</span>
        <span className="spacer" />
        {session && (
          <button type="button" className="sim-btn" onClick={onBackToQueue}>
            {t('sim.back')}
          </button>
        )}
        <button
          type="button"
          className="sim-btn"
          onClick={() => {
            writeHidden(true);
            setHidden(true);
          }}
        >
          {t('sim.hide')}
        </button>
      </div>

      <div className="sim-row">
        <span className="sm" data-testid="sim-active">
          {active
            ? t('sim.active', {
                name: active.name,
                scale: active.scale.scaleId,
                target: formatWeight(active.targetMg, uom),
              })
            : t('sim.noActive')}
        </span>
      </div>

      <div className="sim-row">
        <button
          type="button"
          className="sim-btn"
          disabled={!active || busy}
          onClick={() =>
            active &&
            void run('sim.dispense', () => simDispense(active.scale.scaleId, active.targetMg))
          }
        >
          {t('sim.dispense')}
        </button>
        <button
          type="button"
          className="sim-btn"
          disabled={!active || busy}
          onClick={() =>
            active &&
            void run('sim.overshoot', () =>
              simOvershoot(active.scale.scaleId, active.targetMg, active.toleranceMg),
            )
          }
        >
          {t('sim.overshoot')}
        </button>
      </div>

      <div className="sim-row">
        <label className="label" htmlFor="sim-weight">
          {t('sim.weightLabel', { uom })}
        </label>
        <input
          id="sim-weight"
          type="text"
          inputMode="decimal"
          value={weightText}
          onChange={(e) => setWeightText(e.target.value)}
        />
        <button
          type="button"
          className="sim-btn"
          disabled={!active || busy}
          onClick={() =>
            active &&
            withWeight(weightText, 'sim.setWeight', (mg) => simSetWeight(active.scale.scaleId, mg))
          }
        >
          {t('sim.setWeight')}
        </button>
        <label className="label" htmlFor="sim-remove">
          {t('sim.removeLabel', { uom })}
        </label>
        <input
          id="sim-remove"
          type="text"
          inputMode="decimal"
          value={removeText}
          onChange={(e) => setRemoveText(e.target.value)}
        />
        <button
          type="button"
          className="sim-btn"
          disabled={!active || busy}
          onClick={() =>
            active &&
            withWeight(removeText, 'sim.remove', (mg) => simRemove(active.scale.scaleId, mg))
          }
        >
          {t('sim.remove')}
        </button>
      </div>

      <div className="sim-row">
        <label className="label" htmlFor="sim-scan">
          {t('sim.scanLabel')}
        </label>
        <input
          id="sim-scan"
          type="text"
          value={scanCode}
          onChange={(e) => setScanCode(e.target.value)}
        />
        <button
          type="button"
          className="sim-btn"
          disabled={busy || scanCode.trim() === ''}
          onClick={() =>
            void run('sim.scan', async () => typeIntoPage(await simScan(scanCode.trim())))
          }
        >
          {t('sim.scan')}
        </button>
      </div>

      <div className="sim-row">
        <span className="label">{t('sim.faults')}</span>
        {SIM_DEVICES.map((device) => (
          <button
            key={device}
            type="button"
            className="sim-btn"
            aria-pressed={faults?.[device] ?? false}
            disabled={!faults || busy}
            onClick={() => toggleFault(device)}
          >
            {t(`sim.device.${device}`)}
          </button>
        ))}
        <span className="spacer" />
        <button
          type="button"
          className="sim-btn"
          disabled={busy}
          onClick={() =>
            void run('sim.reset', async () => {
              await simReset();
              setFaultsAttempt((n) => n + 1);
            })
          }
        >
          {t('sim.reset')}
        </button>
      </div>

      {message && (
        <div className={`sim-msg${message.kind === 'error' ? ' error' : ''}`} role="status">
          {message.text}
        </div>
      )}
    </section>
  );
}
