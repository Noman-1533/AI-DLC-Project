import { Injectable } from '@nestjs/common';

/**
 * Training-only OrgaTEX outage switch (DB-6, story 003). Held in memory as the story requires;
 * a server restart or the training reset clears it.
 */
@Injectable()
export class OrgatexFaultState {
  private unavailable = false;
  private lateMs = 0;

  get isUnavailable(): boolean {
    return this.unavailable;
  }

  /**
   * Bolt 014 (story 011 AC4): the consumption endpoint STORES the posting, then waits this long
   * before answering, so the gateway times out on a posting that OrgaTEX has (an ambiguous failure).
   */
  get lateResponseMs(): number {
    return this.lateMs;
  }

  set(unavailable: boolean): void {
    this.unavailable = unavailable;
  }

  setLateResponse(ms: number): void {
    this.lateMs = ms;
  }
}
