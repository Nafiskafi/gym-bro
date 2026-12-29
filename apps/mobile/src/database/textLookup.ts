import type { SQLiteDatabase } from 'expo-sqlite';

import {
  insertFoodEntries,
  type MealCategory,
  type NewFoodEntry,
} from '@/database/foodEntries';
import { allFoods, localDateKey } from '@/nutrition/catalog';
import { parseUnderstoodItems, type UnderstoodItem } from '@/services/textLookup';

export type PendingFoodLookup = {
  id: string;
  description: string;
  meal_category: MealCategory;
  local_date: string;
  status: 'pending' | 'ready';
  result_json: string | null;
  photo_file: string | null;
  last_error: string | null;
  created_at: string;
};

export async function savePendingFoodLookup(
  db: SQLiteDatabase,
  description: string,
  mealCategory: MealCategory,
): Promise<string> {
  const trimmed = description.trim();
  if (!trimmed || trimmed.length > 300) {
    throw new RangeError('Food description must be between 1 and 300 characters.');
  }
  const id = createId();
  const now = new Date();
  const timestamp = now.toISOString();
  await db.runAsync(
    `INSERT INTO pending_food_lookups (
      id, description, meal_category, local_date, status, result_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'pending', NULL, ?, ?)`,
    id,
    trimmed,
    mealCategory,
    localDateKey(now),
    timestamp,
    timestamp,
  );
  return id;
}

export async function savePendingPhoto(
  db: SQLiteDatabase,
  photoFile: string,
): Promise<string> {
  const id = createId();
  const now = new Date();
  await db.runAsync(
    `INSERT INTO pending_food_lookups (
      id, description, meal_category, local_date, status, photo_file, created_at, updated_at
    ) VALUES (?, 'Food photo', 'other', ?, 'pending', ?, ?, ?)`,
    id,
    localDateKey(now),
    photoFile,
    now.toISOString(),
    now.toISOString(),
  );
  return id;
}

export async function savePendingResult(
  db: SQLiteDatabase,
  id: string,
  items: UnderstoodItem[],
): Promise<void> {
  await db.runAsync(
    `UPDATE pending_food_lookups
        SET status = 'ready', result_json = ?, last_error = NULL, updated_at = ?
      WHERE id = ?`,
    JSON.stringify(items),
    new Date().toISOString(),
    id,
  );
}

export async function setPendingLookupError(
  db: SQLiteDatabase,
  id: string,
  error: string | null,
): Promise<void> {
  await db.runAsync(
    `UPDATE pending_food_lookups SET last_error = ? WHERE id = ? AND status = 'pending'`,
    error,
    id,
  );
}

export async function getPhotoConsent(db: SQLiteDatabase): Promise<boolean> {
  const row = await db.getFirstAsync<{ value: string }>(
    "SELECT value FROM preferences WHERE key = 'photo_lookup_consent'",
  );
  return row?.value === 'true';
}

export async function setPhotoConsent(
  db: SQLiteDatabase,
  consented: boolean,
): Promise<void> {
  await db.runAsync(
    `INSERT INTO preferences (key, value, updated_at)
     VALUES ('photo_lookup_consent', ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    String(consented),
    new Date().toISOString(),
  );
}

/** Lists every waiting item, whatever its date, so none can be lost at midnight. */
export async function listPendingFoodLookups(
  db: SQLiteDatabase,
): Promise<PendingFoodLookup[]> {
  return db.getAllAsync<PendingFoodLookup>(
    `SELECT id, description, meal_category, local_date, status, result_json,
            photo_file, last_error, created_at
       FROM pending_food_lookups
      ORDER BY created_at DESC`,
  );
}

export async function getPendingFoodLookup(
  db: SQLiteDatabase,
  id: string,
): Promise<PendingFoodLookup | null> {
  return db.getFirstAsync<PendingFoodLookup>(
    `SELECT id, description, meal_category, local_date, status, result_json,
            photo_file, last_error, created_at
       FROM pending_food_lookups
      WHERE id = ?`,
    id,
  );
}

export async function deletePendingFoodLookup(
  db: SQLiteDatabase,
  id: string,
): Promise<void> {
  await db.runAsync('DELETE FROM pending_food_lookups WHERE id = ?', id);
}

export async function confirmPendingFoodLookup(
  db: SQLiteDatabase,
  id: string,
  entries: NewFoodEntry[],
  mealCategory?: MealCategory,
): Promise<void> {
  const pending = await getPendingFoodLookup(db, id);
  if (!pending) throw new Error('Pending food description no longer exists.');
  if (pending.status !== 'ready') {
    throw new Error('This food is still being understood. Try again when it is ready.');
  }
  const date = new Date(pending.created_at);
  await db.withTransactionAsync(async () => {
    await insertFoodEntries(
      db,
      entries.map((entry, index) => ({
        ...entry,
        mealCategory: mealCategory ?? pending.meal_category,
        date,
        idempotencyKey: `pending-${id}-${index}`,
        entryMethod: pending.photo_file ? 'photo' : 'manual',
      })),
    );
    await deletePendingFoodLookup(db, id);
  });
}

export async function getCachedFoodDescription(
  db: SQLiteDatabase,
  description: string,
): Promise<UnderstoodItem[] | null> {
  const row = await db.getFirstAsync<{ result_json: string }>(
    'SELECT result_json FROM food_description_cache WHERE normalized_description = ?',
    normalize(description),
  );
  if (!row) return null;
  try {
    return parseUnderstoodItems(JSON.parse(row.result_json) as unknown, allFoods);
  } catch {
    // Saved by an older catalogue: look it up again instead of failing forever.
    return null;
  }
}

export async function cacheUnderstoodDescription(
  db: SQLiteDatabase,
  description: string,
  items: UnderstoodItem[],
  pendingId?: string,
): Promise<void> {
  const now = new Date().toISOString();
  const normalized = normalize(description);
  const resultJson = JSON.stringify(items);
  await db.runAsync(
    `INSERT INTO food_description_cache (normalized_description, description, result_json, created_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(normalized_description) DO UPDATE SET
       description = excluded.description,
       result_json = excluded.result_json,
       created_at = excluded.created_at`,
    normalized,
    description.trim(),
    resultJson,
    now,
  );
  if (pendingId) await savePendingResult(db, pendingId, items);
}

export async function getOnlineLookupSettings(
  db: SQLiteDatabase,
): Promise<{ enabled: boolean; consented: boolean }> {
  const rows = await db.getAllAsync<{ key: string; value: string }>(
    `SELECT key, value FROM preferences
      WHERE key IN ('online_food_lookup_enabled', 'online_food_lookup_consent')`,
  );
  const values = new Map(rows.map((row) => [row.key, row.value]));
  const consented = values.get('online_food_lookup_consent') === 'true';
  return {
    enabled: consented && values.get('online_food_lookup_enabled') === 'true',
    consented,
  };
}

export async function setOnlineLookupSettings(
  db: SQLiteDatabase,
  enabled: boolean,
  consented: boolean,
): Promise<void> {
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    for (const [key, value] of [
      ['online_food_lookup_enabled', enabled && consented ? 'true' : 'false'],
      ['online_food_lookup_consent', consented ? 'true' : 'false'],
    ]) {
      await db.runAsync(
        `INSERT INTO preferences (key, value, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        key,
        value,
        now,
      );
    }
  });
}

function normalize(value: string): string {
  return value.normalize('NFKC').toLocaleLowerCase().replace(/\s+/g, ' ').trim();
}

function createId(): string {
  return `lookup-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
