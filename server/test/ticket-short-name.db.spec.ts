import { loadTicketShortNames } from '../src/modules/tickets/infrastructure/short-name-master.loader';
import { readScenario } from '../src/shared/training-scenario/training-scenario';
import { withTestPrisma } from './test-db';

/** Bolt 015, plan decision 3: the seed load of the ticket short names (weighingms_test). */
describe('loadTicketShortNames (seed)', () => {
  const rows = () =>
    withTestPrisma((p) => p.ticketShortName.findMany({ orderBy: { dyestuffCode: 'asc' } }));

  afterAll(async () => {
    await withTestPrisma((p) => loadTicketShortNames(p, readScenario()));
  });

  it('makes the table exactly the scenario list: adds, renames and removes; idempotent', async () => {
    const scenario = readScenario();
    await withTestPrisma((p) => loadTicketShortNames(p, scenario));
    await withTestPrisma((p) => loadTicketShortNames(p, scenario));
    expect(await rows()).toHaveLength(5);

    const changed = structuredClone(scenario);
    changed.weighingms.ticketShortNames = [
      { dyestuffCode: 'AUX-0101', shortName: 'Glauber' },
      { dyestuffCode: 'DYE-3310', shortName: 'Navy' },
    ];
    await withTestPrisma((p) => loadTicketShortNames(p, changed));
    expect(await rows()).toEqual([
      { dyestuffCode: 'AUX-0101', shortName: 'Glauber' },
      { dyestuffCode: 'DYE-3310', shortName: 'Navy' },
    ]);

    delete changed.weighingms.ticketShortNames;
    await withTestPrisma((p) => loadTicketShortNames(p, changed));
    expect(await rows()).toEqual([]);
  });
});
