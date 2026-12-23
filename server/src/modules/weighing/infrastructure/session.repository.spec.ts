import { Prisma } from '../../../generated/prisma/client';
import type { PrismaService } from '../../../shared/prisma/prisma.service';
import { OpenSessionExistsError, SessionRepository } from './session.repository';

const NEW = {
  batchId: 'B-1',
  operatorId: 'OP-01',
  batch: { orderNo: 'SO', machine: 'M', shade: 'S' },
  startedAt: new Date(),
  components: [],
};
const EVENT = { type: 'SESSION_STARTED' as const, operatorId: 'OP-01', payload: {} };

describe('SessionRepository.create error mapping', () => {
  const repo = (error: unknown) =>
    new SessionRepository({
      weighingSession: { create: jest.fn().mockRejectedValue(error) },
    } as unknown as PrismaService);

  it('a unique violation (the one-ACTIVE-per-batch index) → OpenSessionExistsError', async () => {
    const unique = new Prisma.PrismaClientKnownRequestError('dup', {
      code: 'P2002',
      clientVersion: 'test',
    });
    await expect(repo(unique).create(NEW, EVENT)).rejects.toBeInstanceOf(OpenSessionExistsError);
  });

  it('any other database error passes through unchanged', async () => {
    const other = new Prisma.PrismaClientKnownRequestError('fk', {
      code: 'P2003',
      clientVersion: 'test',
    });
    await expect(repo(other).create(NEW, EVENT)).rejects.toBe(other);
  });
});

describe('SessionRepository.save error mapping (bolt 010)', () => {
  const SESSION = {
    sessionId: 'S-1',
    batchId: 'B-1',
    operatorId: 'OP-01',
    status: 'ACTIVE' as const,
    batch: { orderNo: 'SO', machine: 'M', shade: 'S' },
    startedAt: new Date(),
    completedAt: null,
    writeBack: null,
    components: [],
  };
  const RECORD = { seq: 3 } as Parameters<SessionRepository['save']>[4];
  const repo = (error: unknown) =>
    new SessionRepository({
      $transaction: jest.fn().mockRejectedValue(error),
    } as unknown as PrismaService);
  const unique = new Prisma.PrismaClientKnownRequestError('dup', {
    code: 'P2002',
    clientVersion: 'test',
  });

  it('a second record for the same (session, seq) → ComponentChangedError (409 upstream)', async () => {
    await expect(repo(unique).save(SESSION, [], [], new Date(), RECORD)).rejects.toMatchObject({
      name: 'ComponentChangedError',
      seq: 3,
    });
  });

  it('a unique violation without a record, or any other error, passes through unchanged', async () => {
    await expect(repo(unique).save(SESSION, [], [], new Date())).rejects.toBe(unique);
    const other = new Error('db down');
    await expect(repo(other).save(SESSION, [], [], new Date(), RECORD)).rejects.toBe(other);
  });
});
