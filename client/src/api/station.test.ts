import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./http', () => ({ request: vi.fn() }));
const { request } = await import('./http');
const station = await import('./station');
const requestMock = vi.mocked(request);

describe('station API calls (Workbook Step 19: the screen gets its data from the API)', () => {
  beforeEach(() => requestMock.mockReset());

  it('getQueue → GET /station/batches', async () => {
    requestMock.mockResolvedValue({ items: [] });
    await station.getQueue();
    expect(requestMock).toHaveBeenCalledWith('GET', '/station/batches');
  });

  it('getOperators → GET /station/operators, unwrapping items', async () => {
    requestMock.mockResolvedValue({ items: [{ operatorId: 'OP-01' }] });
    await expect(station.getOperators()).resolves.toEqual([{ operatorId: 'OP-01' }]);
    expect(requestMock).toHaveBeenCalledWith('GET', '/station/operators');
  });

  it('getStationStatus → GET /station/status', async () => {
    requestMock.mockResolvedValue({});
    await station.getStationStatus();
    expect(requestMock).toHaveBeenCalledWith('GET', '/station/status');
  });

  it('startSession → POST /station/sessions with batch and operator', async () => {
    requestMock.mockResolvedValue({});
    await station.startSession('B-24187', 'OP-01');
    expect(requestMock).toHaveBeenCalledWith('POST', '/station/sessions', {
      batchId: 'B-24187',
      operatorId: 'OP-01',
    });
  });
});
