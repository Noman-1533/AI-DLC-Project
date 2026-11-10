import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { OPERATORS, SESSION } from '../__fixtures__/station';
import { TopBar } from './TopBar';

describe('TopBar (story 001 AC1, AC2, AC4; S2)', () => {
  afterEach(cleanup);

  it('without a batch: brand, station id and operator; no crumb', () => {
    render(<TopBar stationId="STN-01" operator={OPERATORS[0]} batch={null} />);
    expect(screen.getByText('WeighingMS')).toBeTruthy();
    expect(screen.getByText('STN-01')).toBeTruthy();
    expect(screen.getByTestId('operator-chip').textContent).toBe('Operator R. Karim · Shift A');
    expect(screen.queryByTestId('batch-crumb')).toBeNull();
  });

  it('with an open session: "BATCH B-24187 · ORDER SO-9931 · MACHINE JET-04"', () => {
    render(<TopBar stationId="STN-01" operator={OPERATORS[0]} batch={SESSION.batch} />);
    expect(screen.getByTestId('batch-crumb').textContent).toBe(
      'BATCH B-24187 · ORDER SO-9931 · MACHINE JET-04',
    );
  });

  it('before the operator is chosen and the queue is loaded: brand only', () => {
    render(<TopBar stationId={null} operator={null} batch={null} />);
    expect(screen.queryByTestId('operator-chip')).toBeNull();
    expect(screen.getByRole('banner').textContent).toBe('WeighingMS');
  });
});
