import { useCallback, useState } from 'react';
import type { Operator, SessionView } from './api/types';
import { useStationStatus } from './hooks/useStationStatus';
import { t } from './i18n/en';
import { ErrorBoundary } from './shell/ErrorBoundary';
import { OperatorPicker } from './shell/OperatorPicker';
import { StatusStrip } from './shell/StatusStrip';
import { TopBar } from './shell/TopBar';
import { QueueView } from './views/QueueView';
import { WeighPlaceholder } from './views/WeighPlaceholder';

const OPERATOR_KEY = 'weighingms.operator';

/** The operator stays for the browser session (plan decision 5). Storage may be unavailable. */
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
 * Station HMI: S1 device frame, S2 top bar, S3 status strip and the current view.
 * All data comes from the station API (client/src/api); no rule is decided here.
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

  return (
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
              <WeighPlaceholder session={session} onBack={() => setSession(null)} />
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
      {!operator && <OperatorPicker onChosen={chooseOperator} />}
    </div>
  );
}
