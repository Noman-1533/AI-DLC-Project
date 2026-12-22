import { lazy, Suspense, useCallback, useState } from 'react';
import type { Operator, SessionView } from './api/types';
import { useStationStatus } from './hooks/useStationStatus';
import { t } from './i18n/en';
import { ErrorBoundary } from './shell/ErrorBoundary';
import { OperatorPicker } from './shell/OperatorPicker';
import { StatusStrip } from './shell/StatusStrip';
import { TopBar } from './shell/TopBar';
import { QueueView } from './views/QueueView';
import { WeighView } from './views/weigh/WeighView';

/** Training panel (story 007): left out of the bundle when VITE_TRAINING_PANEL=false. */
const SimulationPanel =
  import.meta.env.VITE_TRAINING_PANEL === 'false'
    ? null
    : lazy(() =>
        import('./features/simulation/SimulationPanel').then((m) => ({
          default: m.SimulationPanel,
        })),
      );

const OPERATOR_KEY = 'weighingms.operator';

/** The operator stays for the browser session (bolt 008, plan decision 5). Storage may be unavailable. */
function loadOperator(): Operator | null {
  try {
    const raw = sessionStorage.getItem(OPERATOR_KEY);
    return raw ? (JSON.parse(raw) as Operator) : null;
  } catch {
    return null;
  }
}

function saveOperator(operator: Operator): void {
  try {
    sessionStorage.setItem(OPERATOR_KEY, JSON.stringify(operator));
  } catch {
    // Not kept: the picker simply appears again after a reload.
  }
}

/**
 * Station HMI: S1 device frame, S2 top bar, S3 status strip and the current view, with the
 * training panel outside the frame. All data comes from the station API (client/src/api);
 * no rule is decided here.
 */
export function App() {
  const [operator, setOperator] = useState<Operator | null>(loadOperator);
  const [stationId, setStationId] = useState<string | null>(null);
  const [session, setSession] = useState<SessionView | null>(null);
  const { status, reachable } = useStationStatus();

  const chooseOperator = useCallback((chosen: Operator) => {
    saveOperator(chosen);
    setOperator(chosen);
  }, []);
  const backToQueue = useCallback(() => setSession(null), []);

  return (
    <>
      <div className="device">
        <div className="screen">
          <TopBar stationId={stationId} operator={operator} batch={session?.batch ?? null} />
          <div>
            {reachable === false && (
              <div className="banner" role="alert">
                {t('strip.unreachable')}
              </div>
            )}
          </div>
          <main>
            <ErrorBoundary>
              {session ? (
                <WeighView session={session} onSession={setSession} onLeave={backToQueue} />
              ) : (
                operator && (
                  <QueueView
                    operatorId={operator.operatorId}
                    scannerEnabled
                    onStationId={setStationId}
                    onStarted={setSession}
                  />
                )
              )}
            </ErrorBoundary>
          </main>
          <StatusStrip status={status} />
        </div>
      </div>
      {SimulationPanel && (
        <Suspense fallback={null}>
          <SimulationPanel session={session} onBackToQueue={backToQueue} />
        </Suspense>
      )}
      {!operator && <OperatorPicker onChosen={chooseOperator} />}
    </>
  );
}
