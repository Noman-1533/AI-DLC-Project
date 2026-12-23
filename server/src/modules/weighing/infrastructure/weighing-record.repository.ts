import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/prisma/prisma.service';
import type { WeighingRecordDraft } from '../domain/weighing-record';

/**
 * Reads WeighingRecords (story 006). Read only: a record is inserted only with its confirmation,
 * through SessionRepository.save, and never updated or deleted (NFR-7; the DB refuses, ADR-004).
 */
@Injectable()
export class WeighingRecordRepository {
  constructor(private readonly prisma: PrismaService) {}

  findBySession(sessionId: string): Promise<WeighingRecordDraft[]> {
    return this.prisma.weighingRecord.findMany({ where: { sessionId }, orderBy: { seq: 'asc' } });
  }

  /** Story 012 / Workbook Step 25: every record of a batch, across its sessions, in seq order. */
  findByBatch(batchId: string) {
    return this.prisma.weighingRecord.findMany({
      where: { batchId },
      orderBy: [{ confirmedAt: 'asc' }, { seq: 'asc' }],
      include: {
        operator: { select: { operatorId: true, name: true, shift: true } },
        supervisor: { select: { supervisorId: true, name: true } },
      },
    });
  }

  /** Bolt 015: the session's records with operator and supervisor, for the weighing ticket. */
  findBySessionWithPeople(sessionId: string) {
    return this.prisma.weighingRecord.findMany({
      where: { sessionId },
      orderBy: { seq: 'asc' },
      include: { operator: { select: { operatorId: true, name: true } } },
    });
  }

  findBySessionAndSeq(sessionId: string, seq: number): Promise<WeighingRecordDraft | null> {
    return this.prisma.weighingRecord.findUnique({ where: { sessionId_seq: { sessionId, seq } } });
  }
}
