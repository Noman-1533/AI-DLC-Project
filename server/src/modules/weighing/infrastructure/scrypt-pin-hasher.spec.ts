import { ScryptPinHasher } from './scrypt-pin-hasher';

describe('ScryptPinHasher (bolt 012, NFR-12 / NFR-13)', () => {
  const hasher = new ScryptPinHasher();

  it('stores scrypt$N$r$p$salt$hash, never the PIN itself; salts differ per hash', async () => {
    const a = await hasher.hash('482913');
    const b = await hasher.hash('482913');
    expect(a).toMatch(/^scrypt\$16384\$8\$1\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
    expect(a).not.toContain('482913');
    expect(a).not.toBe(b);
  });

  it('verifies the right PIN and refuses a wrong one', async () => {
    const stored = await hasher.hash('482913');
    await expect(hasher.verify('482913', stored)).resolves.toBe(true);
    await expect(hasher.verify('482914', stored)).resolves.toBe(false);
    await expect(hasher.verify('', stored)).resolves.toBe(false);
  });

  it.each([
    ['empty', ''],
    ['not scrypt', 'bcrypt$12$abc$def$x$y'],
    ['too few parts', 'scrypt$16384$8$1$abc'],
    ['bad parameters', 'scrypt$x$8$1$YWJj$ZGVm'],
    ['empty salt', 'scrypt$16384$8$1$$ZGVm'],
  ])('a malformed hash (%s) is refused, not thrown', async (_label, stored) => {
    await expect(hasher.verify('482913', stored)).resolves.toBe(false);
  });
});
