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
