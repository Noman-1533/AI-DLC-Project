import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsString, Matches } from 'class-validator';

/** Plan decision 3: 1-64 characters, no spaces or control characters (a wedge scan ends in Enter). */
export const SCAN_CODE_PATTERN = /^[^\s\p{Cc}]{1,64}$/u;

export class ScanRecordDto {
  @ApiProperty({ example: 'B-24187' })
  code: string;

  @ApiProperty({ format: 'date-time', example: '2026-11-06T10:30:00.000Z' })
  scannedAt: string;
}

/** Scanner status for the status strip (DB-3, IR-18). */
export class ScannerStatusDto {
  @ApiProperty({ example: true, description: 'False while the training scanner fault is on' })
  online: boolean;

  @ApiProperty({ type: ScanRecordDto, nullable: true, description: 'The last injected scan' })
  lastScan: ScanRecordDto | null;
}

/** TRAINING ONLY: a code to "scan" (DB-3). */
export class ScanDto {
  @ApiProperty({ example: 'B-24187', description: '1-64 characters, no spaces' })
  @IsString()
  @Matches(SCAN_CODE_PATTERN, {
    message: 'code must be 1-64 characters with no spaces or control characters',
  })
  code: string;
}

export class ScanResultDto extends ScanRecordDto {
  @ApiProperty({
    example: 'keyboard-wedge',
    description: 'How a real scanner delivers it: keystrokes into the page (IR-15)',
  })
  delivery: 'keyboard-wedge';

  @ApiProperty({
    example: 'B-24187\n',
    description: 'The keystrokes the page receives: the code followed by Enter',
  })
  keystrokes: string;
}

export class ScanListDto {
  @ApiProperty({ type: [ScanRecordDto] })
  items: ScanRecordDto[];
}

/** TRAINING ONLY: scanner fault switch (DB-6). */
export class ScannerFaultDto {
  @ApiProperty({ example: true, description: 'true = scanner offline; false = restore it' })
  @IsBoolean()
  offline: boolean;
}

export class ScannerFaultStateDto {
  @ApiProperty({ example: false })
  offline: boolean;
}
