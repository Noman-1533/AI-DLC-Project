import { randomUUID } from 'node:crypto';
import { resetWeighingSessions, withTestPrisma } from './test-db';

/**
 * ADR-004 guard: the `refuse_change` trigger on `weighing_record` and `audit_event` is hand-written
 * SQL in the bolt 010 migration. If a squash or a regenerated migration drops it, this test fails.
 */
describe('weighing_record and audit_event are insert-only (database level, ADR-004)', () => {
  const sessionId = randomUUID();

  beforeEach(async () => {
    await resetWeighingSessions();
    await withTestPrisma(async (prisma) => {
      await prisma.weighingSession.create({
        data: {
          sessionId,
          batchId: 'B-DB-IO',
          operatorId: 'OP-01',
          orderNo: 'SO-T',
          machine: 'M',
          shade: 'S',
          startedAt: new Date(),
          components: {
            create: [
              {
                seq: 1,
                dyestuffCode: 'DYE-4471',
                name: 'Yellow',
                uom: 'g',
                lotNo: 'L',
                containerId: 'C-12',
                tareMg: 214_000,
                targetMg: 94_000,
                toleranceMg: 500,
                scaleId: 'scale-3kg',
                state: 'CONFIRMED',
                actualMg: 94_200,
              },
            ],
          },
          events: {
            create: [{ type: 'SESSION_STARTED', operatorId: 'OP-01', payload: {}, at: new Date() }],
          },
          records: {
            create: [
              {
                seq: 1,
                batchId: 'B-DB-IO',
                dyestuffCode: 'DYE-4471',
                name: 'Yellow',
                lotNo: 'L',
                containerId: 'C-12',
                tareMg: 214_000,
                scaleId: 'scale-3kg',
                actualMg: 94_200,
                targetMg: 94_000,
                tolMinMg: 93_500,
                tolMaxMg: 94_500,
                result: 'IN_TOLERANCE',
                stable: true,
                operatorId: 'OP-01',
                confirmedAt: new Date(),
              },
            ],
          },
        },
      });
    });
  });
  afterAll(resetWeighingSessions);

  it.each(['weighing_record', 'audit_event'])(
    '%s: UPDATE is refused by the trigger',
    async (table) => {
      await withTestPrisma(async (prisma) => {
        const column = table === 'weighing_record' ? 'actual_mg = 1' : "type = 'X'";
        await expect(
          prisma.$executeRawUnsafe(`UPDATE "weighingms"."${table}" SET ${column}`),
        ).rejects.toThrow(`insert-only table: ${table}`);
      });
    },
  );

  it.each(['weighing_record', 'audit_event'])(
    '%s: DELETE is refused by the trigger',
    async (table) => {
      await withTestPrisma(async (prisma) => {
        await expect(
          prisma.$executeRawUnsafe(`DELETE FROM "weighingms"."${table}"`),
        ).rejects.toThrow(`insert-only table: ${table}`);
      });
    },
  );

  it('Prisma update and deleteMany on a record fail too (any path, not only raw SQL)', async () => {
    await withTestPrisma(async (prisma) => {
      await expect(prisma.weighingRecord.updateMany({ data: { actualMg: 1 } })).rejects.toThrow(
        'insert-only table: weighing_record',
      );
      await expect(prisma.auditEvent.deleteMany()).rejects.toThrow(
        'insert-only table: audit_event',
      );
      expect(await prisma.weighingRecord.count()).toBe(1);
      expect(await prisma.auditEvent.count()).toBe(1);
    });
  });

  it('deleting a session that has events is refused: the cascade fires the trigger', async () => {
    const eventsOnly = randomUUID();
    await withTestPrisma(async (prisma) => {
      await prisma.weighingSession.create({
        data: {
          sessionId: eventsOnly,
          batchId: 'B-DB-IO2',
          operatorId: 'OP-01',
          orderNo: 'SO-T',
          machine: 'M',
          shade: 'S',
          startedAt: new Date(),
          events: {
            create: [{ type: 'SESSION_STARTED', operatorId: 'OP-01', payload: {}, at: new Date() }],
          },
        },
      });
      await expect(
        prisma.weighingSession.delete({ where: { sessionId: eventsOnly } }),
      ).rejects.toThrow('insert-only table: audit_event');
      expect(await prisma.weighingSession.count({ where: { sessionId: eventsOnly } })).toBe(1);
    });
  });

  it('a session with a record cannot be deleted either (the record has no cascade)', async () => {
    await withTestPrisma(async (prisma) => {
      await expect(prisma.weighingSession.delete({ where: { sessionId } })).rejects.toThrow();
      expect(await prisma.weighingRecord.count({ where: { sessionId } })).toBe(1);
    });
  });

  it('INSERT still works', async () => {
    await withTestPrisma(async (prisma) => {
      await prisma.auditEvent.create({
        data: {
          sessionId,
          type: 'RETARE',
          operatorId: 'OP-01',
          payload: { seq: 1 },
          at: new Date(),
        },
      });
      expect(await prisma.auditEvent.count({ where: { sessionId } })).toBe(2);
    });
  });
});
