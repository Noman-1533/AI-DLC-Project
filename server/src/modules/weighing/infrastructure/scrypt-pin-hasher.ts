import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Injectable } from '@nestjs/common';
import type { PinHasher } from '../application/pin-hasher';

const scrypt = promisify(scryptCallback) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: { N: number; r: number; p: number },
) => Promise<Buffer>;

const N = 16384;
const R = 8;
const P = 1;
const KEY_LENGTH = 32;

/**
 * Supervisor PIN hashing with `node:crypto` scrypt (no extra dependency). Stored format:
 * `scrypt$N$r$p$<salt base64>$<hash base64>`. Training grade (T-03), but the PIN never leaves
 * this class: it is not logged, not put in an error, and compared with timingSafeEqual.
 */
@Injectable()
export class ScryptPinHasher implements PinHasher {
  async hash(pin: string): Promise<string> {
    const salt = randomBytes(16);
    const key = await scrypt(pin, salt, KEY_LENGTH, { N, r: R, p: P });
    return ['scrypt', N, R, P, salt.toString('base64'), key.toString('base64')].join('$');
  }

  async verify(pin: string, stored: string): Promise<boolean> {
    const parts = stored.split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
    const [n, r, p] = parts.slice(1, 4).map(Number);
    if (![n, r, p].every((v) => Number.isInteger(v) && v > 0)) return false;
    const salt = Buffer.from(parts[4], 'base64');
    const expected = Buffer.from(parts[5], 'base64');
    if (salt.length === 0 || expected.length === 0) return false;
    const key = await scrypt(pin, salt, expected.length, { N: n, r, p });
    return timingSafeEqual(key, expected);
  }
}
