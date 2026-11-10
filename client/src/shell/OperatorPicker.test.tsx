import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OPERATORS } from '../__fixtures__/station';
import { ApiError } from '../api/http';

vi.mock('../api/station', () => ({ getOperators: vi.fn() }));
const { getOperators } = await import('../api/station');
const { OperatorPicker } = await import('./OperatorPicker');
const getOperatorsMock = vi.mocked(getOperators);

describe('OperatorPicker (story 001 AC4)', () => {
  beforeEach(() => getOperatorsMock.mockReset());
  afterEach(cleanup);

  it('lists the operators from the API with the default one preselected', async () => {
    getOperatorsMock.mockResolvedValue(OPERATORS);
    render(<OperatorPicker onChosen={vi.fn()} />);
    const karim = await screen.findByRole('button', { name: /R\. Karim · Shift A/ });
    expect(karim.getAttribute('aria-pressed')).toBe('true');
    expect(karim.textContent).toContain('default');
    expect(screen.getByRole('button', { name: /S\. Akter/ }).getAttribute('aria-pressed')).toBe(
      'false',
    );
  });

  it('Continue hands over the preselected operator in one touch', async () => {
    getOperatorsMock.mockResolvedValue(OPERATORS);
    const onChosen = vi.fn();
    render(<OperatorPicker onChosen={onChosen} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
    expect(onChosen).toHaveBeenCalledWith(OPERATORS[0]);
  });

  it('another operator can be chosen', async () => {
    getOperatorsMock.mockResolvedValue(OPERATORS);
    const onChosen = vi.fn();
    render(<OperatorPicker onChosen={onChosen} />);
    fireEvent.click(await screen.findByRole('button', { name: /S\. Akter/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(onChosen).toHaveBeenCalledWith(OPERATORS[1]);
  });

  it('no default operator → Continue stays disabled until one is touched', async () => {
    getOperatorsMock.mockResolvedValue(OPERATORS.map((o) => ({ ...o, isDefault: false })));
    render(<OperatorPicker onChosen={vi.fn()} />);
    const proceed = await screen.findByRole('button', { name: 'Continue' });
    expect((proceed as HTMLButtonElement).disabled).toBe(true);
  });

  it('a failed load shows its code and Retry loads again', async () => {
    getOperatorsMock
      .mockRejectedValueOnce(new ApiError(0, 'NETWORK_UNREACHABLE', 'down'))
      .mockResolvedValueOnce(OPERATORS);
    render(<OperatorPicker onChosen={vi.fn()} />);
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Operators could not be loaded (NETWORK_UNREACHABLE).',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(screen.getByText('Loading operators…')).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Continue' })).toBeTruthy();
  });

  it('a failure that is not an ApiError still shows a message', async () => {
    getOperatorsMock.mockRejectedValueOnce(new Error('socket hang up'));
    render(<OperatorPicker onChosen={vi.fn()} />);
    expect((await screen.findByRole('alert')).textContent).toContain('(UNKNOWN)');
  });
});
