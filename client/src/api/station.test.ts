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

  it('getSession → GET /station/sessions/{id}', async () => {
    requestMock.mockResolvedValue({});
    await station.getSession('s-1');
    expect(requestMock).toHaveBeenCalledWith('GET', '/station/sessions/s-1');
  });

  it('getLive → GET /station/sessions/{id}/live (Workbook Step 21: the weight comes from the API)', async () => {
    requestMock.mockResolvedValue({});
    await station.getLive('s-1');
    expect(requestMock).toHaveBeenCalledWith('GET', '/station/sessions/s-1/live');
  });

  it('getRecipe → GET /station/batches/{id}/recipe', async () => {
    requestMock.mockResolvedValue({});
    await station.getRecipe('B-24187');
    expect(requestMock).toHaveBeenCalledWith('GET', '/station/batches/B-24187/recipe');
  });

  it('ids are URL-encoded', async () => {
    requestMock.mockResolvedValue({});
    await station.getLive('a/b?c');
    expect(requestMock).toHaveBeenCalledWith('GET', '/station/sessions/a%2Fb%3Fc/live');
  });
});

describe('component commands (bolt 011 → bolt 010 routes)', () => {
  beforeEach(() => requestMock.mockReset().mockResolvedValue({}));
  const base = '/station/sessions/s-1/components/3';

  it('retare → POST …/components/{seq}/retare, no body', async () => {
    await station.retare('s-1', 3);
    expect(requestMock).toHaveBeenCalledWith('POST', `${base}/retare`);
  });

  it('verifyScan → POST …/verify with the scanned code', async () => {
    await station.verifyScan('s-1', 3, 'DYE-4471');
    expect(requestMock).toHaveBeenCalledWith('POST', `${base}/verify`, { code: 'DYE-4471' });
  });

  it('confirm → POST …/confirm with NO body: the server reads the scale (T-05)', async () => {
    await station.confirm('s-1', 3);
    expect(requestMock).toHaveBeenCalledWith('POST', `${base}/confirm`);
    expect(requestMock.mock.calls[0]).toHaveLength(2);
  });

  it('quit → POST …/quit, no body; the session id is URL-encoded', async () => {
    await station.quit('a/b', 3);
    expect(requestMock).toHaveBeenCalledWith('POST', '/station/sessions/a%2Fb/components/3/quit');
  });
});

describe('supervisor override calls (bolt 013 → bolt 012 routes)', () => {
  beforeEach(() => requestMock.mockReset().mockResolvedValue({}));
  const base = '/station/sessions/s-1/components/3';

  it('getSupervisors → GET /station/supervisors, unwrapping items', async () => {
    requestMock.mockResolvedValue({ items: [{ supervisorId: 'SUP-01' }] });
    await expect(station.getSupervisors()).resolves.toEqual([{ supervisorId: 'SUP-01' }]);
    expect(requestMock).toHaveBeenCalledWith('GET', '/station/supervisors');
  });

  it('requestOverride → POST …/override-request; cancelOverride → POST …/override-request/cancel', async () => {
    await station.requestOverride('s-1', 3);
    await station.cancelOverride('s-1', 3);
    expect(requestMock).toHaveBeenNthCalledWith(1, 'POST', `${base}/override-request`);
    expect(requestMock).toHaveBeenNthCalledWith(2, 'POST', `${base}/override-request/cancel`);
  });

  it('override → POST …/override with the PIN in the BODY only, never the URL', async () => {
    const input = { supervisorId: 'SUP-01', pin: '482913', reason: 'Re-dye agreed' };
    await station.override('s-1', 3, input);
    expect(requestMock).toHaveBeenCalledWith('POST', `${base}/override`, input);
    expect(String(requestMock.mock.calls[0][1])).not.toContain('482913');
  });
});

describe('V3 calls (bolt 016 → bolt 014 and 015 routes)', () => {
  beforeEach(() => requestMock.mockReset().mockResolvedValue({}));
  const base = '/station/sessions/s%2F1';

  it('getSummary → GET …/summary; retryWriteBack → POST …/write-back (no body)', async () => {
    await station.getSummary('s/1');
    await station.retryWriteBack('s/1');
    expect(requestMock).toHaveBeenNthCalledWith(1, 'GET', `${base}/summary`);
    expect(requestMock).toHaveBeenNthCalledWith(2, 'POST', `${base}/write-back`);
  });

  it('getTicket → GET …/ticket; printTicket → POST …/ticket/print (no body: nothing from the UI)', async () => {
    await station.getTicket('s/1');
    await station.printTicket('s/1');
    expect(requestMock).toHaveBeenNthCalledWith(1, 'GET', `${base}/ticket`);
    expect(requestMock).toHaveBeenNthCalledWith(2, 'POST', `${base}/ticket/print`);
  });
});
