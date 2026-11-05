import { Module } from '@nestjs/common';
import { DummyOrgatexService } from './application/dummy-orgatex.service';
import { DummyOrgatexController } from './dummy-orgatex.controller';
import { OrgatexRepository } from './infrastructure/orgatex.repository';

/** Training substitute for OrgaTEX. Owns the `orgatex` schema; exports nothing. */
@Module({
  controllers: [DummyOrgatexController],
  providers: [DummyOrgatexService, OrgatexRepository],
})
export class DummyOrgatexModule {}
