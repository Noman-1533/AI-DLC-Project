import { Injectable } from '@nestjs/common';

/**
 * Training-only OrgaTEX outage switch (DB-6, story 003). Held in memory as the story requires;
 * a server restart or the training reset clears it.
 */
@Injectable()
export class OrgatexFaultState {
  private unavailable = false;

  get isUnavailable(): boolean {
    return this.unavailable;
  }

  set(unavailable: boolean): void {
    this.unavailable = unavailable;
  }
}
