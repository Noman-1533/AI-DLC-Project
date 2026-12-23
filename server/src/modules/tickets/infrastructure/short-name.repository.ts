import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/prisma/prisma.service';

/** Reads the ticket short names (plan decision 3) for the given dyestuff codes. */
@Injectable()
export class ShortNameRepository {
  constructor(private readonly prisma: PrismaService) {}

  async forCodes(codes: string[]): Promise<Map<string, string>> {
    const rows = await this.prisma.ticketShortName.findMany({
      where: { dyestuffCode: { in: codes } },
    });
    return new Map(rows.map((r) => [r.dyestuffCode, r.shortName]));
  }
}
