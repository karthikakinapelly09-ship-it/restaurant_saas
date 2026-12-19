import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(crypto.scrypt);
const KEY_LENGTH = 64;

/**
 * Hashes a plaintext password using scrypt with a random 16-byte salt.
 * Format matches prisma/seed.ts: "<saltHex>:<derivedKeyHex>".
 */
export async function hashPassword(plainText: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = (await scryptAsync(plainText, salt, KEY_LENGTH)) as Buffer;
  return `${salt}:${derivedKey.toString('hex')}`;
}

/**
 * Verifies a plaintext password against a stored "<saltHex>:<derivedKeyHex>" hash
 * using constant-time comparison to prevent timing side-channels.
 */
export async function verifyPassword(plainText: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split(':');
  if (parts.length !== 2) {
    return false;
  }

  const [salt, keyHex] = parts;
  if (!salt || !keyHex || keyHex.length !== KEY_LENGTH * 2) {
    return false;
  }

  let storedKey: Buffer;
  try {
    storedKey = Buffer.from(keyHex, 'hex');
  } catch {
    return false;
  }

  if (storedKey.length !== KEY_LENGTH) {
    return false;
  }

  const derivedKey = (await scryptAsync(plainText, salt, KEY_LENGTH)) as Buffer;
  return crypto.timingSafeEqual(storedKey, derivedKey);
}
