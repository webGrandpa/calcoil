import type { VesselLock } from './store';

/**
 * The password on editing saved vessels. The app has no server, so this is a lock on the screens of
 * one phone, not protection of the data: it keeps a saved vessel from being changed by whoever happens
 * to hold the phone. Only a salted, slow hash of the password is stored (and travels in backup files).
 */

const ITERATIONS = 150_000;
/** A typed password opens editing for this long. */
export const VESSEL_EDIT_MINUTES = 30;
export const MIN_PASSWORD = 4;

const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
const unhex = (s: string) => new Uint8Array((s.match(/../g) ?? []).map((h) => parseInt(h, 16)));

/** The browser can hash a password (it cannot on a page served without https). */
export const canLock = () => typeof crypto !== 'undefined' && !!crypto.subtle;

async function derive(password: string, salt: Uint8Array<ArrayBuffer>): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS }, key, 256);
  return hex(new Uint8Array(bits));
}

export async function makeLock(password: string): Promise<VesselLock> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt: hex(salt), hash: await derive(password, salt) };
}

/** Whether the password is the one the lock was made with; false when it cannot be checked at all. */
export async function opensLock(lock: VesselLock, password: string): Promise<boolean> {
  try {
    return (await derive(password, unhex(lock.salt))) === lock.hash;
  } catch {
    return false;
  }
}
