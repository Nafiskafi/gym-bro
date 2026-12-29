import type { SQLiteDatabase } from 'expo-sqlite';

import {
  cacheUnderstoodDescription,
  getCachedFoodDescription,
  getOnlineLookupSettings,
  getPhotoConsent,
  listPendingFoodLookups,
  savePendingResult,
  setPendingLookupError,
  type PendingFoodLookup,
} from '@/database/textLookup';
import { allFoods } from '@/nutrition/catalog';
import {
  TextLookupError,
  understandDescription,
  understandPhoto,
  type UnderstoodItem,
} from '@/services/textLookup';

export type LookupDependencies = {
  isOnline: () => Promise<boolean>;
  readKey: () => Promise<string | null>;
  readPhoto: (name: string) => Promise<string>;
  onChange?: () => void;
  understandText?: typeof understandDescription;
  understandImage?: typeof understandPhoto;
};

/**
 * Works through everything waiting for Gemini. Returns true when something is still
 * waiting that is worth trying again later without the user doing anything.
 */
export async function processPendingLookups(
  db: SQLiteDatabase,
  deps: LookupDependencies,
): Promise<boolean> {
  const waiting = (await listPendingFoodLookups(db)).filter(
    // These wait for the user to press "Try again".
    (lookup) => lookup.status === 'pending' && !needsUserRetry(lookup),
  );
  if (waiting.length === 0) return false;

  const mark = async (lookup: PendingFoodLookup, error: string | null) => {
    if (lookup.last_error === error) return;
    lookup.last_error = error;
    await setPendingLookupError(db, lookup.id, error);
    deps.onChange?.();
  };

  const [settings, photoConsent, key] = await Promise.all([
    getOnlineLookupSettings(db),
    getPhotoConsent(db),
    deps.readKey(),
  ]);
  const allowed: PendingFoodLookup[] = [];
  for (const lookup of waiting) {
    if (key && (lookup.photo_file ? photoConsent : settings.enabled))
      allowed.push(lookup);
    else await mark(lookup, 'off');
  }
  if (!key || allowed.length === 0) return false;

  // Oldest first, so meals are finished in the order they were added.
  allowed.reverse();
  let stopReason = (await deps.isOnline()) ? null : 'offline';
  for (const lookup of allowed) {
    if (stopReason) {
      await mark(lookup, stopReason);
      continue;
    }
    await mark(lookup, null);
    try {
      await understand(db, lookup, key, deps);
      deps.onChange?.();
    } catch (error) {
      const kind = error instanceof TextLookupError ? error.kind : 'invalid';
      const rejected = error instanceof TextLookupError && kind === 'rejected';
      await mark(lookup, rejected ? `rejected:${error.detail}` : kind);
      if (kind !== 'invalid' && kind !== 'rejected') stopReason = kind;
    }
  }
  return stopReason !== null && stopReason !== 'bad-key';
}

async function understand(
  db: SQLiteDatabase,
  lookup: PendingFoodLookup,
  key: string,
  deps: LookupDependencies,
): Promise<void> {
  if (lookup.photo_file) {
    const photo = await deps.readPhoto(lookup.photo_file);
    const items = await retryInvalid(() =>
      (deps.understandImage ?? understandPhoto)(photo, allFoods, key),
    );
    // Kept only on this row: photos share one description, so caching would mix them up.
    await savePendingResult(db, lookup.id, items);
    return;
  }
  const items =
    (await getCachedFoodDescription(db, lookup.description)) ??
    (await retryInvalid(() =>
      (deps.understandText ?? understandDescription)(lookup.description, allFoods, key),
    ));
  await cacheUnderstoodDescription(db, lookup.description, items, lookup.id);
}

/** The model sometimes returns one malformed answer; a second try usually fixes it. */
async function retryInvalid(
  request: () => Promise<UnderstoodItem[]>,
): Promise<UnderstoodItem[]> {
  try {
    return await request();
  } catch (error) {
    if (error instanceof TextLookupError && error.kind === 'invalid') return request();
    throw error;
  }
}

export function needsUserRetry(lookup: Pick<PendingFoodLookup, 'last_error'>): boolean {
  return (
    lookup.last_error === 'invalid' || Boolean(lookup.last_error?.startsWith('rejected:'))
  );
}

/** Google's own explanation, when it refused the request. */
export function rejectionDetail(lookup: Pick<PendingFoodLookup, 'last_error'>): string {
  return lookup.last_error?.startsWith('rejected:')
    ? lookup.last_error.slice('rejected:'.length)
    : '';
}

export function pendingLookupStatus(
  lookup: Pick<PendingFoodLookup, 'status' | 'last_error'>,
): string {
  if (lookup.status === 'ready') return 'Ready to review';
  if (lookup.last_error?.startsWith('rejected:')) {
    return 'Google rejected this · tap to see why';
  }
  switch (lookup.last_error) {
    case null:
      return 'Analysing…';
    case 'offline':
      return 'Waiting for internet · will finish by itself';
    case 'off':
      return 'Paused · add a key and turn this on in Settings';
    case 'bad-key':
      return 'Google rejected the key · check Settings';
    case 'rate-limit':
      return 'Google limit reached · will try again';
    case 'invalid':
      return 'Could not understand this · tap to try again';
    default:
      return 'Google is not responding · will try again';
  }
}
