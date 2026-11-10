import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/prisma/prisma.service';

export interface OperatorRecord {
  operatorId: string;
  name: string;
  shift: string;
  isDefault: boolean;
}

/** The seeded operator list (D-12). Read-only at runtime. */
@Injectable()
export class OperatorRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Default operator first, then by name. */
  list(): Promise<OperatorRecord[]> {
    return this.prisma.operator.findMany({
      orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
      select: { operatorId: true, name: true, shift: true, isDefault: true },
    });
  }

  findById(operatorId: string): Promise<OperatorRecord | null> {
    return this.prisma.operator.findUnique({
      where: { operatorId },
      select: { operatorId: true, name: true, shift: true, isDefault: true },
    });
  }
}
