import { BatchStatus, decideSelection, stationFlags } from './station-batch';

describe('station batch rules (D-04)', () => {
  it.each<[BatchStatus, boolean, boolean]>([
    ['RELEASED', true, false],
    ['WEIGHING', false, true],
    ['QUEUED', false, false],
    ['WEIGHED', false, false],
    ['CANCELLED', false, false],
  ])('%s → isSelectable %s, isResumable %s (story 001 AC2)', (status, selectable, resumable) => {
    expect(stationFlags(status)).toEqual({ isSelectable: selectable, isResumable: resumable });
  });

  it.each<[BatchStatus, ReturnType<typeof decideSelection>]>([
    ['RELEASED', 'start'],
    ['WEIGHING', 'resume'],
    ['QUEUED', 'refuse'],
    ['WEIGHED', 'refuse'],
    ['CANCELLED', 'refuse'],
  ])('selecting a %s batch → %s (story 002)', (status, decision) => {
    expect(decideSelection(status)).toBe(decision);
  });
});
