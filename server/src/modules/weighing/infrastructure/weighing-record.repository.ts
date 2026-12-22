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

  findBySessionAndSeq(sessionId: string, seq: number): Promise<WeighingRecordDraft | null> {
    return this.prisma.weighingRecord.findUnique({ where: { sessionId_seq: { sessionId, seq } } });
  }
}
