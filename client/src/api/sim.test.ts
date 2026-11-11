import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./http', () => ({ request: vi.fn() }));
const { request } = await import('./http');
const sim = await import('./sim');
const requestMock = vi.mocked(request);

describe('training controls /api/_sim (story 007)', () => {
  beforeEach(() => requestMock.mockReset());

  it('dispense, overshoot, set weight and remove go to the scale given', async () => {
    requestMock.mockResolvedValue({});
    await sim.simDispense('scale-3kg', 94000);
    await sim.simOvershoot('scale-3kg', 94000, 500);
    await sim.simSetWeight('scale-32kg', 24000000);
    await sim.simRemove('scale-3kg', 1000);
    expect(requestMock.mock.calls).toEqual([
      ['POST', '/_sim/scales/scale-3kg/dispense', { landingMg: 94000 }],
      ['POST', '/_sim/scales/scale-3kg/overshoot', { targetMg: 94000, toleranceMg: 500 }],
      ['POST', '/_sim/scales/scale-32kg/set-weight', { weightMg: 24000000 }],
      ['POST', '/_sim/scales/scale-3kg/remove', { weightMg: 1000 }],
    ]);
  });

  it('scan returns the keystrokes a wedge scanner types', async () => {
    requestMock.mockResolvedValue({ keystrokes: 'B-24187\n' });
    await expect(sim.simScan('B-24187')).resolves.toBe('B-24187\n');
    expect(requestMock).toHaveBeenCalledWith('POST', '/_sim/scanner/scan', { code: 'B-24187' });
  });

  it('reset → POST /_sim/reset', async () => {
    requestMock.mockResolvedValue({});
    await sim.simReset();
    expect(requestMock).toHaveBeenCalledWith('POST', '/_sim/reset');
  });

  it('there are five fault switches; each uses its own path and field', async () => {
    requestMock.mockResolvedValue({});
    expect(sim.SIM_DEVICES).toEqual(['scale-3kg', 'scale-32kg', 'scanner', 'printer', 'orgatex']);
    for (const d of sim.SIM_DEVICES) await sim.simSetFault(d, true);
    expect(requestMock.mock.calls).toEqual([
      ['POST', '/_sim/scales/scale-3kg/fault', { offline: true }],
      ['POST', '/_sim/scales/scale-32kg/fault', { offline: true }],
      ['POST', '/_sim/scanner/fault', { offline: true }],
      ['POST', '/_sim/printer/fault', { unavailable: true }],
      ['POST', '/_sim/orgatex/fault', { unavailable: true }],
    ]);
  });

  it('simGetFaults reads all five switches', async () => {
    requestMock.mockImplementation((...args: unknown[]) => {
      const path = String(args[1]);
      return Promise.resolve(
        path.includes('scale-3kg')
          ? { offline: true }
          : path.includes('orgatex')
            ? { unavailable: true }
            : { offline: false, unavailable: false },
      );
    });
    await expect(sim.simGetFaults()).resolves.toEqual({
      'scale-3kg': true,
      'scale-32kg': false,
      scanner: false,
      printer: false,
      orgatex: true,
    });
  });
});
