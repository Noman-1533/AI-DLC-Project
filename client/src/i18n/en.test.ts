import { describe, expect, it } from 'vitest';
import { en, t, tKnown } from './en';

describe('English resource file (NFR-16)', () => {
  it('fills placeholders', () => {
    expect(t('queue.empty', { stationId: 'STN-01' })).toBe('No batches released for STN-01');
    expect(t('error.startFailed', { batchId: 'B-1', code: 'X' })).toBe(
      'Could not start batch B-1 (X)',
    );
  });

  it('leaves a placeholder without a value visible rather than dropping it', () => {
    expect(t('queue.empty')).toBe('No batches released for {stationId}');
  });

  it('tKnown: a string for known server codes, null otherwise', () => {
    expect(tKnown('error.BATCH_NOT_FOUND')).toBe('Batch not found');
    expect(tKnown('error.SOMETHING_NEW')).toBeNull();
  });

  it('has the messages the stories name, word for word', () => {
    expect(en['error.BATCH_NOT_RELEASED']).toBe('Batch not released');
    expect(en['error.BATCH_NOT_FOUND']).toBe('Batch not found');
    expect(en['error.ORGATEX_UNAVAILABLE']).toBe('OrgaTEX unavailable');
    expect(en['strip.unreachable']).toBe('Station server not reachable');
    expect(en['queue.scanTitle']).toBe('Scan a batch card to begin');
  });

  it('every string is non-empty', () => {
    expect(Object.entries(en).filter(([, v]) => v.trim() === '')).toEqual([]);
  });
});
