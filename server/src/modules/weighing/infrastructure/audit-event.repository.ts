import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../shared/prisma/prisma.service';
import type { SessionEvent } from '../domain/weighing-session';

export interface AuditEventRecord {
  eventId: string;
  type: string;
  operatorId: string;
  at: Date;
  payload: unknown;
}

/** What a ticket print hands back to be recorded (bolt 015): its result and its audit event. */
export interface TicketPrintOutcome<T> {
  result: T;
  event: SessionEvent;
  at: Date;
}

/** Longest a ticket print may hold its session lock: the printer timeout plus a margin. */
const TICKET_LOCK_TIMEOUT_MS = 15_000;

/**
 * Reads a session's audit trail (story 012, FR-19), and records ticket prints (bolt 015). Events
 * are only ever inserted, never updated or deleted (NFR-7, ADR-004).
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

  /**
   * Serialises the ticket prints of one session (bolt 015, plan decision 8): locks the session row,
   * passes `print` the number of earlier successful prints (TICKET events), and appends the event
   * it returns in the same transaction. A `print` that throws records nothing.
   */
  async withTicketLock<T>(
    sessionId: string,
    print: (priorPrints: number) => Promise<TicketPrintOutcome<T>>,
  ): Promise<T> {
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw(
          Prisma.sql`SELECT 1 FROM "weighingms"."weighing_session" WHERE "session_id" = ${sessionId}::uuid FOR UPDATE`,
        );
        const priorPrints = await tx.auditEvent.count({ where: { sessionId, type: 'TICKET' } });
        const outcome = await print(priorPrints);
        await tx.auditEvent.create({
          data: {
            sessionId,
            type: outcome.event.type,
            operatorId: outcome.event.operatorId,
            payload: outcome.event.payload as Prisma.InputJsonValue,
            at: outcome.at,
          },
        });
        return outcome.result;
      },
      { timeout: TICKET_LOCK_TIMEOUT_MS, maxWait: TICKET_LOCK_TIMEOUT_MS },
    );
  }

  /** The session's successful prints so far (TICKET + TICKET_REPRINT events), oldest first. */
  listTicketPrints(sessionId: string): Promise<AuditEventRecord[]> {
    return this.prisma.auditEvent.findMany({
      where: { sessionId, type: { in: ['TICKET', 'TICKET_REPRINT'] } },
      orderBy: [{ at: 'asc' }, { recordedOrder: 'asc' }],
      select: { eventId: true, type: true, operatorId: true, at: true, payload: true },
    });
  }
}
