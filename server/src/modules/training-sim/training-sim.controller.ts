import { Controller, HttpCode, Post } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { TrainingResetRegistry } from './training-reset.registry';

export class TrainingResetResultDto {
  @ApiProperty({ example: ['orgatex'], description: 'Parts of the training state that were reset' })
  reset: string[];
}

/** TRAINING ONLY: restores the training scenario so a demo can be repeated (DB-2). */
@ApiTags('Training only: simulation controls')
@Controller('_sim')
export class TrainingSimController {
  constructor(private readonly registry: TrainingResetRegistry) {}

  @Post('reset')
  @HttpCode(200)
  @ApiOperation({
    summary: 'TRAINING ONLY: reset the training scenario',
    description: 'Reloads the seed (B-24187 RELEASED, no postings) and clears injected faults.',
  })
  @ApiOkResponse({ type: TrainingResetResultDto })
  async reset(): Promise<TrainingResetResultDto> {
    return { reset: await this.registry.resetAll() };
  }
}
