import { request } from './http';
import type { Operator, SessionView, StationQueue, StationStatus } from './types';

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
export function startSession(batchId: string, operatorId: string): Promise<SessionView> {
  return request<SessionView>('POST', '/station/sessions', { batchId, operatorId });
}
