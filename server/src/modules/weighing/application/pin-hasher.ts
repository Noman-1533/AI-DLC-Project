/**
 * Port for supervisor PIN hashing (bolt 012 design, NFR-12 / NFR-13). The PIN itself is never
 * stored, logged or returned: only `hash(pin)` is kept, and `verify` compares in constant time.
 */
export interface PinHasher {
  hash(pin: string): Promise<string>;
  /** False for a wrong PIN or a malformed hash; never throws with the PIN in the message. */
  verify(pin: string, stored: string): Promise<boolean>;
}

export const PIN_HASHER = Symbol('PIN_HASHER');
