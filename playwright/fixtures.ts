import { randomInt } from 'node:crypto';
import {
  test as base,
  expect,
  type APIRequestContext,
  type Locator,
  type Page,
} from '@playwright/test';
import { E2E_API } from './e2e-env';
// Loads `.env` and points DATABASE_URL at weighingms_test before the helpers are used.
import '../server/test/test-env';
import { addTestSupervisor, resetWeighingSessions } from '../server/test/test-db';

/** B-24187 with the prototype's actuals (FR-16 AC2): total 35.322 kg. */
export const B24187 = [
  {
    seq: 1,
    name: 'Remazol Brill. Blue RSPL',
    scaleId: 'scale-3kg',
    weight: '1241.5',
    mg: 1_241_500,
  },
  { seq: 2, name: 'Remazol Red RB', scaleId: 'scale-3kg', weight: '385.4', mg: 385_400 },
  { seq: 3, name: 'Remazol Yellow RGB', scaleId: 'scale-3kg', weight: '94.2', mg: 94_200 },
  { seq: 4, name: 'Sodium Sulphate', scaleId: 'scale-32kg', weight: '23.980', mg: 23_980_000 },
  { seq: 5, name: 'Soda Ash', scaleId: 'scale-32kg', weight: '9.621', mg: 9_621_000 },
] as const;

export const E2E_SUPERVISOR = { supervisorId: 'SUP-E2E', name: 'E2E Supervisor' };

/** The Workbook Step 30 scenario names, in the Workbook's order (plan decision 5). */
export type Step30Scenario =
  | 'Scale unavailable'
  | 'Scanner unavailable'
  | 'OrgaTEX unavailable'
  | 'Printer unavailable'
  | 'Invalid weight'
  | 'Over tolerance'
  | 'Under tolerance'
  | 'Re-tare'
  | 'Quit'
  | 'Incomplete batch';

/** Declares a test's Step 30 scenario up front, so a failing test still gets its (FAIL) row. */
export function step30Scenario(scenario: Step30Scenario) {
  return { annotation: { type: 'step30-scenario', description: scenario } };
}

/** Records one row of the Step 30 table; the failure-matrix reporter writes it out. */
export function step30(scenario: Step30Scenario, expected: string, actual: string): void {
  test.info().annotations.push({
    type: 'step30',
    description: JSON.stringify({ scenario, expected, actual }),
  });
}

interface ApiAnswer<T = unknown> {
  status: number;
  body: T;
}

/** Calls to the server under test (setup through `/api/_sim`, assertions on stable codes). */
export class StationApi {
  constructor(private readonly request: APIRequestContext) {}

  async call<T = Record<string, unknown>>(
    method: 'GET' | 'POST',
    path: string,
    data?: unknown,
  ): Promise<ApiAnswer<T>> {
    const response = await this.request.fetch(`${E2E_API}${path}`, {
      method,
      data: data === undefined ? undefined : data,
    });
    const text = await response.text();
    return { status: response.status(), body: (text ? JSON.parse(text) : null) as T };
  }

  async fault(device: string, unavailable: boolean): Promise<void> {
    const path =
      device === 'orgatex' || device === 'printer' || device === 'scanner'
        ? `/_sim/${device}/fault`
        : `/_sim/scales/${device}/fault`;
    const body =
      device === 'orgatex' || device === 'printer' ? { unavailable } : { offline: unavailable };
    const answer = await this.call('POST', path, body);
    expect(answer.status, `fault ${device}`).toBe(200);
  }

  async waitForNet(scaleId: string, mg: number): Promise<void> {
    await expect
      .poll(async () => {
        const w = (
          await this.call<{ weightMg: number; isStable: boolean }>(
            'GET',
            `/scales/${scaleId}/weight`,
          )
        ).body;
        return w.isStable ? w.weightMg : null;
      })
      .toBe(mg);
  }

  /** Starts B-24187 and confirms its first `count` components through the API (test setup). */
  async weighB24187(count: number): Promise<string> {
    const started = await this.call<{ sessionId: string }>('POST', '/station/sessions', {
      batchId: 'B-24187',
      operatorId: 'OP-01',
    });
    expect(started.status).toBe(201);
    const id = started.body.sessionId;
    for (let i = 0; i < count; i++) {
      const c = B24187[i];
      await this.call('POST', `/_sim/scales/${c.scaleId}/set-weight`, { weightMg: c.mg });
      const confirmed = await this.call(
        'POST',
        `/station/sessions/${id}/components/${c.seq}/confirm`,
      );
      expect(confirmed.status, `confirm ${c.seq}`).toBe(201);
      const next = B24187[i + 1];
      if (next && next.scaleId === c.scaleId) {
        await this.call('POST', `/_sim/scales/${c.scaleId}/remove`, { weightMg: c.mg });
        await this.waitForNet(c.scaleId, -c.mg);
        await this.call('POST', `/station/sessions/${id}/components/${next.seq}/retare`);
      }
    }
    return id;
  }

  async postings(batchId: string): Promise<number> {
    const answer = await this.call<{ items: unknown[] }>(
      'GET',
      `/_sim/orgatex/postings?batchId=${batchId}`,
    );
    return answer.body.items.length;
  }
}

/** The station screens, driven the way an operator and a trainer use them. */
export class Station {
  constructor(
    readonly page: Page,
    readonly api: StationApi,
  ) {}

  // ── locators ──
  get confirmKey(): Locator {
    return this.page.getByRole('button', { name: /^OK · Confirm/ });
  }
  get statusLine(): Locator {
    return this.page.locator('.status-line');
  }
  get weighedNow(): Locator {
    return this.page.getByTestId('weighed-now');
  }
  /** The message line under the keys (weigh screen and V3 share the `.weigh-msg` line). */
  get message(): Locator {
    return this.page.locator('.weigh-msg');
  }
  get heading(): Locator {
    return this.page.locator('main h2');
  }
  get strip(): Locator {
    return this.page.getByRole('contentinfo', { name: 'Station status' });
  }
  rail(seq: number): Locator {
    return this.page.locator(`.comp[data-seq="${seq}"]`);
  }
  queueRow(batchId: string): Locator {
    return this.page.locator('main tr', { hasText: batchId });
  }
  simButton(name: string): Locator {
    return this.page
      .getByRole('region', { name: /TRAINING SIMULATION/i })
      .getByRole('button', { name, exact: true });
  }

  // ── actions ──
  /** Opens the station; picks the default operator when the picker is shown. */
  async open(): Promise<void> {
    await this.page.goto('/');
    const picker = this.page.getByRole('dialog', { name: 'Select operator' });
    const queue = this.page.getByRole('region', { name: 'Scan a batch card to begin' });
    await expect(picker.or(queue)).toBeVisible();
    if (await picker.isVisible()) {
      await picker.getByRole('button', { name: 'Continue' }).click();
      await expect(picker).toBeHidden();
    }
  }

  async openBatch(batchId: string): Promise<void> {
    await this.page.locator('main td', { hasText: new RegExp(`^${batchId}$`) }).click();
  }

  async expectComponent(name: string): Promise<void> {
    await expect(this.heading).toHaveText(name);
  }

  /** Set weight in the simulation panel (the story's edge case: no ramp timing in assertions). */
  async setWeight(value: string, shown: string = value): Promise<void> {
    await this.page.locator('#sim-weight').fill(value);
    await this.simButton('Set weight').click();
    await expect(this.weighedNow).toContainText(shown);
  }

  async retare(): Promise<void> {
    await this.page.getByRole('button', { name: /^Re-tare/ }).click();
    await expect(this.message).toHaveText('Scale tared');
  }

  /** Takes the previous container off the scale (simulation panel Remove); the weight eases down. */
  async removeFromScale(value: string): Promise<void> {
    await this.page.locator('#sim-remove').fill(value);
    await this.simButton('Remove').click();
    // The readout uses the typographic minus sign.
    await expect(this.weighedNow).toContainText(`\u2212${value}`);
  }

  /**
   * Weighs and confirms one component through the UI. On a scale that already carries the
   * previous component, that container is taken off first and the scale re-tared, as at the
   * station (otherwise the 32 kg scale would run out of range).
   */
  async weigh(
    component: (typeof B24187)[number],
    opts: { previousOnScale?: string } = {},
  ): Promise<void> {
    await this.expectComponent(component.name);
    if (opts.previousOnScale) {
      await this.removeFromScale(opts.previousOnScale);
      await this.retare();
    }
    await this.setWeight(component.weight);
    await expect(this.confirmKey).toBeEnabled();
    await this.confirmKey.click();
    // The last confirm opens V3 (no rail any more); every other one marks the rail ✓.
    await expect(
      this.page
        .locator(`.comp[data-seq="${component.seq}"][data-state="confirmed"]`)
        .or(this.page.locator('.done-msg')),
    ).toBeVisible();
  }

  /** Toggles a device fault from the simulation panel's "Faults (device offline)" row. */
  async toggleFault(label: string, pressed: boolean): Promise<void> {
    const button = this.simButton(label);
    if ((await button.getAttribute('aria-pressed')) !== String(pressed)) await button.click();
    await expect(button).toHaveAttribute('aria-pressed', String(pressed));
  }
}

/** A random 6-digit PIN for this run only (plan decision 3); never printed. */
function newPin(): string {
  return String(randomInt(100_000, 1_000_000));
}

interface Fixtures {
  api: StationApi;
  station: Station;
  supervisorPin: string;
}

/**
 * Every test starts from the training reset plus clean weighing sessions on weighingms_test
 * (plan decision 2), and leaves every fault switched off again.
 */
export const test = base.extend<Fixtures>({
  api: async ({ request }, use) => {
    const api = new StationApi(request);
    const reset = await api.call('POST', '/_sim/reset');
    expect(reset.status).toBe(200);
    await resetWeighingSessions();
    await use(api);
    await api.call('POST', '/_sim/reset');
  },
  station: async ({ page, api }, use) => {
    await use(new Station(page, api));
  },
  supervisorPin: async ({ api }, use) => {
    void api; // the reset above runs first, so the supervisor survives it
    const pin = newPin();
    await addTestSupervisor(E2E_SUPERVISOR.supervisorId, E2E_SUPERVISOR.name, pin);
    await use(pin);
  },
});

export { expect };
