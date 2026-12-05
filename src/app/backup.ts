/** The backup file: everything the app keeps, as JSON the Settings screen can read back. */
import { downloadFile } from '../report/share';
import { STORE_KEY, today } from './store';
import type { Store } from './store';

const JSON_TYPE = 'application/json';
const stamp = () => today().split('.').reverse().join('');

export function downloadBackup(store: Store) {
  downloadFile(new TextEncoder().encode(JSON.stringify(store, null, 1)), `calcoil-backup-${stamp()}.json`, JSON_TYPE);
}

/**
 * The stored text exactly as it is on the phone, for when the app itself cannot be trusted to read it
 * (the error screen). False when there is nothing stored.
 */
export function downloadStoredText(): boolean {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORE_KEY);
  } catch {
    /* storage unavailable */
  }
  if (!raw) return false;
  downloadFile(new TextEncoder().encode(raw), `calcoil-backup-${stamp()}.json`, JSON_TYPE);
  return true;
}

/** Text that could not be read at start (kept aside by loadStore), as a file. */
export function downloadUnreadable(text: string) {
  downloadFile(new TextEncoder().encode(text), `calcoil-unreadable-${stamp()}.txt`, 'text/plain');
}
