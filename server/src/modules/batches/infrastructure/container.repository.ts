import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/prisma/prisma.service';
import type { AssignedContainer } from '../domain/station-recipe';

export interface ContainerRecord {
  containerId: string;
  tareMg: number;
  scaleClass: 'precision' | 'floor';
}

/** Reads WeighingMS's container + tare master (schema `weighingms`). Read-only at runtime. */
@Injectable()
export class ContainerRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listContainers(): Promise<ContainerRecord[]> {
    return this.prisma.container.findMany({ orderBy: { containerId: 'asc' } });
  }

  /** The container of each recipe component of one batch, keyed by seq. */
  async findAssignments(batchId: string): Promise<Map<number, AssignedContainer>> {
    const rows = await this.prisma.containerAssignment.findMany({
      where: { batchId },
      include: { container: true },
    });
    return new Map(
      rows.map((r) => [r.seq, { containerId: r.containerId, tareMg: r.container.tareMg }]),
    );
  }
}
