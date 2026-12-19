import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../password.js';

describe('password utilities', () => {
  it('hashes passwords with unique random salts and verifies matching plaintext', async () => {
    const plain = 'StrongPass#2026';
    const hashA = await hashPassword(plain);
    const hashB = await hashPassword(plain);

    expect(hashA).not.toBe(plain);
    expect(hashA).not.toBe(hashB);
    expect(hashA.split(':')).toHaveLength(2);

    await expect(verifyPassword(plain, hashA)).resolves.toBe(true);
    await expect(verifyPassword(plain, hashB)).resolves.toBe(true);
  });

  it('rejects non-matching passwords and malformed stored hashes', async () => {
    const hash = await hashPassword('CorrectHorseBattery');

    await expect(verifyPassword('WrongPassword', hash)).resolves.toBe(false);
    await expect(verifyPassword('CorrectHorseBattery', 'malformed-hash')).resolves.toBe(false);
    await expect(verifyPassword('CorrectHorseBattery', 'salt:short')).resolves.toBe(false);
  });
});
