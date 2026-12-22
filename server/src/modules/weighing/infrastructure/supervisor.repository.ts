import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/prisma/prisma.service';

export interface SupervisorRecord {
  supervisorId: string;
  name: string;
  isDefault: boolean;
}

/**
 * Supervisors (D-12, bolt 012). `list` never returns the PIN hash; only the override command reads
 * it, through `findWithHash`, to verify a PIN.
 */
@Injectable()
export class SupervisorRepository {
  constructor(private readonly prisma: PrismaService) {}

  list(): Promise<SupervisorRecord[]> {
    return this.prisma.supervisor.findMany({
      select: { supervisorId: true, name: true, isDefault: true },
      orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
    });
  }

  findWithHash(
    supervisorId: string,
  ): Promise<{ supervisorId: string; name: string; pinHash: string } | null> {
    return this.prisma.supervisor.findUnique({
      where: { supervisorId },
      select: { supervisorId: true, name: true, pinHash: true },
    });
  }
}
