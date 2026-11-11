import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tealSession } from '../../__fixtures__/station';
import type { SimFaults } from '../../api/types';

vi.mock('../../api/sim', () => ({
  SIM_DEVICES: ['scale-3kg', 'scale-32kg', 'scanner', 'printer', 'orgatex'],
  simDispense: vi.fn(),
  simOvershoot: vi.fn(),
  simSetWeight: vi.fn(),
  simRemove: vi.fn(),
  simScan: vi.fn(),
  simReset: vi.fn(),
  simSetFault: vi.fn(),
  simGetFaults: vi.fn(),
}));
const sim = vi.mocked(await import('../../api/sim'));
const { ApiError } = await import('../../api/http');
const { SimulationPanel } = await import('./SimulationPanel');

const NO_FAULTS: SimFaults = {
  'scale-3kg': false,
  'scale-32kg': false,
  scanner: false,
  printer: false,
  orgatex: false,
};

const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const message = () => screen.getByRole('status').textContent;
const type = (label: RegExp | string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function renderPanel(activeSeq: number | null = 3, onBackToQueue = vi.fn()) {
  render(
    <SimulationPanel
      session={activeSeq === null ? null : tealSession(activeSeq)}
      onBackToQueue={onBackToQueue}
    />,
  );
  await waitFor(() => expect(button('Scale 3 kg').disabled).toBe(false));
  return onBackToQueue;
}

describe('TRAINING SIMULATION panel (story 007)', () => {
  beforeEach(() => {
    localStorage.clear();
    for (const fn of Object.values(sim)) if (typeof fn === 'function') vi.mocked(fn).mockReset();
    sim.simGetFaults.mockResolvedValue({ ...NO_FAULTS });
    for (const fn of [
      sim.simDispense,
      sim.simOvershoot,
      sim.simSetWeight,
      sim.simRemove,
      sim.simReset,
      sim.simSetFault,
    ])
      fn.mockResolvedValue({});
  });
  afterEach(cleanup);

  it('is titled TRAINING SIMULATION and names the active component, its scale and target', async () => {
    await renderPanel(3);
    expect(screen.getByRole('region', { name: 'TRAINING SIMULATION' })).toBeTruthy();
    expect(screen.getByTestId('sim-active').textContent).toBe(
      'Active component: Remazol Yellow RGB on scale-3kg · target 94.0 g',
    );
  });

  it('without a session the scale controls are disabled and Back to queue is hidden', async () => {
    await renderPanel(null);
    expect(screen.getByTestId('sim-active').textContent).toBe(
      'No active component: start a batch to use the scale controls.',
    );
    for (const name of ['Simulate dispense', 'Simulate overshoot', 'Set weight', 'Remove'])
      expect(button(name).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Back to queue' })).toBeNull();
  });

  it('Simulate dispense lands on the active target on its scale (plan decision 6)', async () => {
    await renderPanel(3);
    fireEvent.click(button('Simulate dispense'));
    await waitFor(() => expect(message()).toBe('Simulate dispense: done'));
    expect(sim.simDispense).toHaveBeenCalledExactlyOnceWith('scale-3kg', 94000);
  });

  it('Simulate overshoot sends the target and tolerance; the server picks the landing', async () => {
    await renderPanel(3);
    fireEvent.click(button('Simulate overshoot'));
    await waitFor(() => expect(message()).toBe('Simulate overshoot: done'));
    expect(sim.simOvershoot).toHaveBeenCalledExactlyOnceWith('scale-3kg', 94000, 500);
  });

  it.each([
    ['93.4', 93400],
    ['93.5', 93500],
    ['94.0', 94000],
    ['94.5', 94500],
    ['94.6', 94600],
    ['60', 60000],
  ])('Set weight "%s" g → %i mg on scale-3kg (Workbook Step 22 values)', async (input, mg) => {
    await renderPanel(3);
    type('Weight (g)', input);
    fireEvent.click(button('Set weight'));
    await waitFor(() => expect(message()).toBe('Set weight: done'));
    expect(sim.simSetWeight).toHaveBeenCalledExactlyOnceWith('scale-3kg', mg);
  });

  it('on Sodium Sulphate the inputs are in kg and act on scale-32kg', async () => {
    await renderPanel(4);
    expect(screen.getByTestId('sim-active').textContent).toBe(
      'Active component: Sodium Sulphate on scale-32kg · target 24.000 kg',
    );
    type('Weight (kg)', '23.88');
    fireEvent.click(button('Set weight'));
    await waitFor(() => expect(sim.simSetWeight).toHaveBeenCalledWith('scale-32kg', 23880000));
    type('Amount (kg)', '0.5');
    fireEvent.click(button('Remove'));
    await waitFor(() => expect(sim.simRemove).toHaveBeenCalledWith('scale-32kg', 500000));
  });

  it('Remove takes the amount off the active scale', async () => {
    await renderPanel(3);
    type('Amount (g)', '10.5');
    fireEvent.click(button('Remove'));
    await waitFor(() => expect(message()).toBe('Remove: done'));
    expect(sim.simRemove).toHaveBeenCalledExactlyOnceWith('scale-3kg', 10500);
  });

  it.each(['', 'abc', '93.45', '-1'])(
    'a bad weight "%s" is refused locally, nothing is sent',
    async (input) => {
      await renderPanel(3);
      type('Weight (g)', input);
      fireEvent.click(button('Set weight'));
      expect(message()).toBe('Enter a weight in g with at most 1 decimals.');
      expect(sim.simSetWeight).not.toHaveBeenCalled();
    },
  );

  it('a failed action shows the server error code', async () => {
    sim.simDispense.mockRejectedValue(new ApiError(404, 'SCALE_NOT_FOUND', 'x'));
    await renderPanel(3);
    fireEvent.click(button('Simulate dispense'));
    await waitFor(() => expect(message()).toBe('Simulate dispense failed (SCALE_NOT_FOUND)'));
  });

  it('Scan types the returned keystrokes into the page, ending with Enter (keyboard wedge)', async () => {
    sim.simScan.mockResolvedValue('B-24187\n');
    const keys: string[] = [];
    const onKey = (e: KeyboardEvent) => keys.push(e.key);
    window.addEventListener('keydown', onKey);
    try {
      await renderPanel(null);
      expect(button('Scan').disabled).toBe(true);
      type('Code', ' B-24187 ');
      fireEvent.click(button('Scan'));
      await waitFor(() => expect(message()).toBe('Scan: done'));
      expect(sim.simScan).toHaveBeenCalledExactlyOnceWith('B-24187');
      expect(keys).toEqual(['B', '-', '2', '4', '1', '8', '7', 'Enter']);
    } finally {
      window.removeEventListener('keydown', onKey);
    }
  });

  it('fault toggles show the server state and switch each device', async () => {
    sim.simGetFaults.mockResolvedValue({ ...NO_FAULTS, orgatex: true });
    await renderPanel(3);
    expect(
      ['Scale 3 kg', 'Scale 32 kg', 'Scanner', 'Printer', 'OrgaTEX'].map((n) =>
        button(n).getAttribute('aria-pressed'),
      ),
    ).toEqual(['false', 'false', 'false', 'false', 'true']);

    fireEvent.click(button('Scale 3 kg'));
    await waitFor(() => expect(button('Scale 3 kg').getAttribute('aria-pressed')).toBe('true'));
    expect(sim.simSetFault).toHaveBeenLastCalledWith('scale-3kg', true);
    expect(message()).toBe('Scale 3 kg: done');

    fireEvent.click(button('OrgaTEX'));
    await waitFor(() => expect(button('OrgaTEX').getAttribute('aria-pressed')).toBe('false'));
    expect(sim.simSetFault).toHaveBeenLastCalledWith('orgatex', false);

    for (const [name, device] of [
      ['Scale 32 kg', 'scale-32kg'],
      ['Scanner', 'scanner'],
      ['Printer', 'printer'],
    ] as const) {
      fireEvent.click(button(name));
      await waitFor(() => expect(sim.simSetFault).toHaveBeenLastCalledWith(device, true));
    }
  });

  it('a failed toggle keeps the old state', async () => {
    sim.simSetFault.mockRejectedValue(new ApiError(500, 'INTERNAL', 'x'));
    await renderPanel(3);
    fireEvent.click(button('Printer'));
    await waitFor(() => expect(message()).toBe('Printer failed (INTERNAL)'));
    expect(button('Printer').getAttribute('aria-pressed')).toBe('false');
  });

  it('fault states that cannot be read leave the toggles disabled with a message', async () => {
    sim.simGetFaults.mockRejectedValue(new ApiError(503, 'SERVICE_UNAVAILABLE', 'x'));
    render(<SimulationPanel session={tealSession(3)} onBackToQueue={vi.fn()} />);
    await waitFor(() =>
      expect(message()).toBe('Fault states could not be read (SERVICE_UNAVAILABLE).'),
    );
    expect(button('Scale 3 kg').disabled).toBe(true);
  });

  it('Reset scenario resets and re-reads the fault states', async () => {
    sim.simGetFaults
      .mockResolvedValueOnce({ ...NO_FAULTS, 'scale-3kg': true })
      .mockResolvedValue({ ...NO_FAULTS });
    await renderPanel(3);
    expect(button('Scale 3 kg').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(button('Reset scenario'));
    await waitFor(() => expect(message()).toBe('Reset scenario: done'));
    expect(sim.simReset).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(button('Scale 3 kg').getAttribute('aria-pressed')).toBe('false'));
    expect(sim.simGetFaults).toHaveBeenCalledTimes(2);
  });

  it('Back to queue calls back', async () => {
    const onBack = await renderPanel(3);
    fireEvent.click(button('Back to queue'));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('Hide collapses the panel to a Show button and is remembered; Show brings it back', async () => {
    await renderPanel(3);
    fireEvent.click(button('Hide'));
    expect(screen.queryByRole('region', { name: 'TRAINING SIMULATION' })).toBeNull();
    expect(localStorage.getItem('weighingms.simPanel.hidden')).toBe('true');
    cleanup();

    render(<SimulationPanel session={tealSession(3)} onBackToQueue={vi.fn()} />);
    fireEvent.click(button('Show training simulation'));
    expect(screen.getByRole('region', { name: 'TRAINING SIMULATION' })).toBeTruthy();
    expect(localStorage.getItem('weighingms.simPanel.hidden')).toBe('false');
  });

  it('buttons are disabled while an action runs', async () => {
    let finish: () => void = () => undefined;
    sim.simDispense.mockImplementation(() => new Promise((r) => (finish = () => r({}))));
    await renderPanel(3);
    fireEvent.click(button('Simulate dispense'));
    await waitFor(() => expect(button('Reset scenario').disabled).toBe(true));
    expect(button('Set weight').disabled).toBe(true);
    finish();
    await waitFor(() => expect(button('Reset scenario').disabled).toBe(false));
  });
});
