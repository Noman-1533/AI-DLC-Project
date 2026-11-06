import { Injectable } from '@nestjs/common';

/** A module that owns training state and knows how to restore it (DB-2 reset). */
export interface TrainingResetParticipant {
  /** Short name reported by `POST /api/_sim/reset`, e.g. "orgatex". */
  name: string;
  reset(): Promise<void>;
}

/**
 * TRAINING ONLY. Modules register here at startup; `POST /api/_sim/reset` resets them all in
 * registration order. Bolt 002 registers the Dummy OrgaTEX; later bolts add the other dummies
 * and the WeighingMS session state (story 003 edge case).
 */
@Injectable()
export class TrainingResetRegistry {
  private readonly participants: TrainingResetParticipant[] = [];

  register(participant: TrainingResetParticipant): void {
    this.participants.push(participant);
  }

  async resetAll(): Promise<string[]> {
    for (const participant of this.participants) {
      await participant.reset();
    }
    return this.participants.map((p) => p.name);
  }
}
