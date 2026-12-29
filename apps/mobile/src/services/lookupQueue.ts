import * as Network from 'expo-network';
import type { SQLiteDatabase } from 'expo-sqlite';

import { savePendingPhoto, setPendingLookupError } from '@/database/textLookup';
import { deletePhoto, readPhotoBase64, storePhoto } from '@/services/foodPhotos';
import { readGoogleAiKey } from '@/services/lookupKey';
import { processPendingLookups } from '@/services/pendingLookups';

const FIRST_RETRY_MS = 60_000;
const LAST_RETRY_MS = 15 * 60_000;

const listeners = new Set<() => void>();
let running = false;
let runAgain = false;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let retryDelay = FIRST_RETRY_MS;

/** Calls the listener whenever a waiting item changes. */
export function onLookupsChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(): void {
  for (const listener of [...listeners]) listener();
}

/**
 * Starts the queue. Only one run is active at a time; it never throws or shows an alert.
 * Pass `newWork` when an item was just added, so a run in progress looks again. Other
 * triggers must not, or a failed photo would be sent twice in a row.
 */
export async function runLookupQueue(db: SQLiteDatabase, newWork = false): Promise<void> {
  if (running) {
    runAgain ||= newWork;
    return;
  }
  running = true;
  stopLookupRetries();
  let retryLater = false;
  try {
    do {
      runAgain = false;
      retryLater = await processPendingLookups(db, {
        isOnline: async () =>
          (await Network.getNetworkStateAsync()).isConnected !== false,
        readKey: readGoogleAiKey,
        readPhoto: readPhotoBase64,
        onChange: notify,
      });
    } while (runAgain);
  } catch (error) {
    console.warn('Food lookup queue stopped', error);
    retryLater = true;
  } finally {
    running = false;
  }
  if (retryLater) {
    retryTimer = setTimeout(() => void runLookupQueue(db), retryDelay);
    retryDelay = Math.min(retryDelay * 2, LAST_RETRY_MS);
  } else {
    retryDelay = FIRST_RETRY_MS;
  }
}

export function stopLookupRetries(): void {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
}

export async function retryLookup(db: SQLiteDatabase, id: string): Promise<void> {
  await setPendingLookupError(db, id, null);
  notify();
  void runLookupQueue(db, true);
}

/** Stores the photo first, so it is safe even with no internet, then starts the queue. */
export async function queuePhoto(
  db: SQLiteDatabase,
  photo: { uri: string; width: number },
): Promise<void> {
  const name = await storePhoto(photo.uri, photo.width);
  try {
    await savePendingPhoto(db, name);
  } catch (error) {
    deletePhoto(name);
    throw error;
  }
  notify();
  void runLookupQueue(db, true);
}
