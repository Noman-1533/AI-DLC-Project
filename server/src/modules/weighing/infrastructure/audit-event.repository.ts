import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/prisma/prisma.service';

export interface AuditEventRecord {
  eventId: string;
  type: string;
  operatorId: string;
  at: Date;
  payload: unknown;
}

/**
 * Reads a session's audit trail (story 012, FR-19). Read only: events are inserted with the change
 * they describe (SessionRepository) and never updated or deleted (NFR-7, ADR-004).
 */
@Injectable()
export class AuditEventRepository {
  constructor(private readonly prisma: PrismaService) {}

  listBySession(sessionId: string): Promise<AuditEventRecord[]> {
    return this.prisma.auditEvent.findMany({
      where: { sessionId },
      orderBy: [{ at: 'asc' }, { recordedOrder: 'asc' }],
      select: { eventId: true, type: true, operatorId: true, at: true, payload: true },
    });
  }
}
