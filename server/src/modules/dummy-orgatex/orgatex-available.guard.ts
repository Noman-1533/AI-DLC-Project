import { CanActivate, Injectable } from '@nestjs/common';
import { DomainError } from '../../shared/errors/domain-error';
import { OrgatexFaultState } from './application/orgatex-fault.state';

/**
 * While the training fault is on, every Dummy OrgaTEX endpoint answers 503 ORGATEX_UNAVAILABLE
 * before any service code runs, so a faulted dummy never changes data.
 */
@Injectable()
export class OrgatexAvailableGuard implements CanActivate {
  constructor(private readonly fault: OrgatexFaultState) {}

  canActivate(): boolean {
    if (this.fault.isUnavailable) {
      throw new DomainError('ORGATEX_UNAVAILABLE', 'OrgaTEX is unavailable', {
        reason: 'training fault',
      });
    }
    return true;
  }
}
