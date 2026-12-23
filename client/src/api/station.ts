import { request } from './http';
import type {
  CompletionView,
  ConfirmResult,
  LiveView,
  LiveViewDone,
  Operator,
  OverrideInput,
  OverrideRequestResult,
  PrintResult,
  QuitResult,
  RetareResult,
  SessionView,
  StartSessionResult,
  StationQueue,
  StationRecipe,
  StationStatus,
  Supervisor,
  TicketView,
  VerifyResult,
  WriteBackView,
} from './types';

/** The station's batch queue from OrgaTEX, via WeighingMS (Workbook Step 19). */
export function getQueue(): Promise<StationQueue> {
  return request<StationQueue>('GET', '/station/batches');
}

export async function getOperators(): Promise<Operator[]> {
  const body = await request<{ items: Operator[] }>('GET', '/station/operators');
  return body.items;
}

export function getStationStatus(): Promise<StationStatus> {
  return request<StationStatus>('GET', '/station/status');
}

/**
 * Selects the batch and starts (or resumes) its weighing session in one call.
 * The server reads the batch and its recipe from OrgaTEX and refuses what may not start.
 */
export function startSession(batchId: string, operatorId: string): Promise<StartSessionResult> {
  return request<StartSessionResult>('POST', '/station/sessions', { batchId, operatorId });
}

export function getSession(sessionId: string): Promise<SessionView> {
  return request<SessionView>('GET', `/station/sessions/${encodeURIComponent(sessionId)}`);
}

/**
 * The active component's reading and the server's evaluation of it (polled ~10 Hz), or the
 * "all confirmed" answer with `activeSeq: null`.
 */
export function getLive(sessionId: string): Promise<LiveView | LiveViewDone> {
  return request<LiveView | LiveViewDone>(
    'GET',
    `/station/sessions/${encodeURIComponent(sessionId)}/live`,
  );
}

const componentPath = (sessionId: string, seq: number, action: string) =>
  `/station/sessions/${encodeURIComponent(sessionId)}/components/${seq}/${action}`;

/** Re-tare (F2, story 004/004): the active component's scale reads 0 again. */
export function retare(sessionId: string, seq: number): Promise<RetareResult> {
  return request<RetareResult>('POST', componentPath(sessionId, seq, 'retare'));
}

/** Scan to verify (story 004/005): is this code the active component's dyestuff? */
export function verifyScan(sessionId: string, seq: number, code: string): Promise<VerifyResult> {
  return request<VerifyResult>('POST', componentPath(sessionId, seq, 'verify'), { code });
}

/** OK · Confirm (F1, story 004/006). No weight is sent: the server reads the scale (T-05). */
export function confirm(sessionId: string, seq: number): Promise<ConfirmResult> {
  return request<ConfirmResult>('POST', componentPath(sessionId, seq, 'confirm'));
}

/** Quit (F4, story 004/007): the weight is discarded and the batch stays resumable. */
export function quit(sessionId: string, seq: number): Promise<QuitResult> {
  return request<QuitResult>('POST', componentPath(sessionId, seq, 'quit'));
}

/** The station recipe; V2 uses it only for the swatch colours (plan decision 2). */
export function getRecipe(batchId: string): Promise<StationRecipe> {
  return request<StationRecipe>('GET', `/station/batches/${encodeURIComponent(batchId)}/recipe`);
}

/** Supervisors for the override dialog (D-12). */
export async function getSupervisors(): Promise<Supervisor[]> {
  const body = await request<{ items: Supervisor[] }>('GET', '/station/supervisors');
  return body.items;
}

/** Ask for a supervisor: every screen shows "OVERRIDE REQUESTED — AWAITING SUPERVISOR". */
export function requestOverride(sessionId: string, seq: number): Promise<OverrideRequestResult> {
  return request<OverrideRequestResult>('POST', componentPath(sessionId, seq, 'override-request'));
}

/** Withdraw the request (idempotent). */
export function cancelOverride(sessionId: string, seq: number): Promise<OverrideRequestResult> {
  return request<OverrideRequestResult>(
    'POST',
    componentPath(sessionId, seq, 'override-request/cancel'),
  );
}

/**
 * Supervisor override (FR-21, ADR-005): confirms an out-of-tolerance weight as OVERRIDDEN. The PIN
 * is sent in the body only; it is never put in the URL, kept, or logged.
 */
export function override(
  sessionId: string,
  seq: number,
  input: OverrideInput,
): Promise<ConfirmResult> {
  return request<ConfirmResult>('POST', componentPath(sessionId, seq, 'override'), input);
}

const sessionPath = (sessionId: string, action: string) =>
  `/station/sessions/${encodeURIComponent(sessionId)}/${action}`;

/** V3 summary and write-back state of a COMPLETE session (story 004/010). */
export function getSummary(sessionId: string): Promise<CompletionView> {
  return request<CompletionView>('GET', sessionPath(sessionId, 'summary'));
}

/** Retry the OrgaTEX write-back (story 004/011): a failure is PENDING, not an error. */
export function retryWriteBack(sessionId: string): Promise<WriteBackView> {
  return request<WriteBackView>('POST', sessionPath(sessionId, 'write-back'));
}

/** The composed weighing ticket for the preview (story 005/001). */
export function getTicket(sessionId: string): Promise<TicketView> {
  return request<TicketView>('GET', sessionPath(sessionId, 'ticket'));
}

/** Print (or reprint) the ticket; `503 PRINTER_UNAVAILABLE` when the printer is down. */
export function printTicket(sessionId: string): Promise<PrintResult> {
  return request<PrintResult>('POST', sessionPath(sessionId, 'ticket/print'));
}
