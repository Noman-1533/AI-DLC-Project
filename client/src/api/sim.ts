/**
 * TRAINING ONLY: the `/api/_sim` controls of the dummy devices (story 006/007).
 * Only the simulation panel (features/simulation) may import this module (architecture test);
 * the HMI never drives the dummies.
 */
import { request } from './http';
import type { SimDevice, SimFaults } from './types';

const scale = (scaleId: string) => `/_sim/scales/${encodeURIComponent(scaleId)}`;

export function simDispense(scaleId: string, landingMg: number): Promise<unknown> {
  return request('POST', `${scale(scaleId)}/dispense`, { landingMg });
}

export function simOvershoot(
  scaleId: string,
  targetMg: number,
  toleranceMg: number,
): Promise<unknown> {
  return request('POST', `${scale(scaleId)}/overshoot`, { targetMg, toleranceMg });
}

export function simSetWeight(scaleId: string, weightMg: number): Promise<unknown> {
  return request('POST', `${scale(scaleId)}/set-weight`, { weightMg });
}

export function simRemove(scaleId: string, weightMg: number): Promise<unknown> {
  return request('POST', `${scale(scaleId)}/remove`, { weightMg });
}

/** Records a scan on the dummy scanner; returns the keystrokes a wedge scanner would type. */
export async function simScan(code: string): Promise<string> {
  const body = await request<{ keystrokes: string }>('POST', '/_sim/scanner/scan', { code });
  return body.keystrokes;
}

export function simReset(): Promise<unknown> {
  return request('POST', '/_sim/reset');
}

/** Each device's fault switch: path and the field that means "down". */
const FAULTS: Record<SimDevice, { path: string; field: 'offline' | 'unavailable' }> = {
  'scale-3kg': { path: `${scale('scale-3kg')}/fault`, field: 'offline' },
  'scale-32kg': { path: `${scale('scale-32kg')}/fault`, field: 'offline' },
  scanner: { path: '/_sim/scanner/fault', field: 'offline' },
  printer: { path: '/_sim/printer/fault', field: 'unavailable' },
  orgatex: { path: '/_sim/orgatex/fault', field: 'unavailable' },
};

export const SIM_DEVICES = Object.keys(FAULTS) as SimDevice[];

export function simSetFault(device: SimDevice, down: boolean): Promise<unknown> {
  const { path, field } = FAULTS[device];
  return request('POST', path, { [field]: down });
}

export async function simGetFaults(): Promise<SimFaults> {
  const states = await Promise.all(
    SIM_DEVICES.map(async (device) => {
      const { path, field } = FAULTS[device];
      const body = await request<Partial<Record<'offline' | 'unavailable', boolean>>>('GET', path);
      return [device, body[field] === true] as const;
    }),
  );
  return Object.fromEntries(states) as SimFaults;
}
