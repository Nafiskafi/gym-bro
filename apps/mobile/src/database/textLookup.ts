import type { SQLiteDatabase } from 'expo-sqlite';

import {
  addFoodEntries,
  type MealCategory,
  type NewFoodEntry,
} from '@/database/foodEntries';
import { allFoods, localDateKey, type NutritionRecord } from '@/nutrition/catalog';
import { parseUnderstoodItems, type UnderstoodItem } from '@/services/textLookup';

export type PendingFoodLookup = {
  id: string;
  description: string;
  meal_category: MealCategory;
  local_date: string;
  status: 'pending' | 'ready';
  result_json: string | null;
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

export async function listPendingFoodLookups(
  db: SQLiteDatabase,
  localDate?: string,
): Promise<PendingFoodLookup[]> {
  if (localDate) {
    return db.getAllAsync<PendingFoodLookup>(
      `SELECT id, description, meal_category, local_date, status, result_json, created_at
         FROM pending_food_lookups
        WHERE local_date = ?
        ORDER BY created_at DESC`,
      localDate,
    );
  }
  return db.getAllAsync<PendingFoodLookup>(
    `SELECT id, description, meal_category, local_date, status, result_json, created_at
       FROM pending_food_lookups
      ORDER BY created_at DESC`,
  );
}

export async function getPendingFoodLookup(
  db: SQLiteDatabase,
  id: string,
): Promise<PendingFoodLookup | null> {
  return db.getFirstAsync<PendingFoodLookup>(
    `SELECT id, description, meal_category, local_date, status, result_json, created_at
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
  await addFoodEntries(
    db,
    entries.map((entry, index) => ({
      ...entry,
      mealCategory: mealCategory ?? pending.meal_category,
      date,
      idempotencyKey: `pending-${id}-${index}`,
    })),
  );
  const result = await db.runAsync('DELETE FROM pending_food_lookups WHERE id = ?', id);
  if (result.changes !== 1) {
    throw new Error('Could not remove the confirmed pending food description.');
  }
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
  return parseUnderstoodItems(JSON.parse(row.result_json) as unknown, allFoods);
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
  await db.withTransactionAsync(async () => {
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

    if (pendingId) {
      const result = await db.runAsync(
        `UPDATE pending_food_lookups
            SET status = 'ready', result_json = ?, updated_at = ?
          WHERE id = ?`,
        resultJson,
        now,
        pendingId,
      );
      if (result.changes !== 1) {
        throw new Error('Pending food lookup no longer exists.');
      }
    }

    for (const item of items) {
      const food = item.foodId
        ? allFoods.find((candidate) => candidate.id === item.foodId)
        : null;
      const nutrients =
        food == null
          ? item.per100g
          : {
              kcal: food.caloriesKcal,
              protein: food.proteinGrams,
              carbs: food.carbohydratesGrams,
              fat: food.fatGrams,
              fibre: food.fibreGrams,
            };
      if (!nutrients) continue;
      await db.runAsync(
        `INSERT INTO food_lookup_cache (
          normalized_name, food_id, per100g_json, units_json, default_unit, source,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'g', ?, ?, ?)
        ON CONFLICT(normalized_name) DO UPDATE SET
          food_id = excluded.food_id,
          per100g_json = excluded.per100g_json,
          units_json = excluded.units_json,
          source = excluded.source,
          updated_at = excluded.updated_at`,
        normalize(item.name),
        item.foodId,
        JSON.stringify(nutrients),
        JSON.stringify(food?.units ?? { g: 1 }),
        food ? food.source : 'AI estimate',
        now,
        now,
      );
    }
  });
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

export function foodRecordForLookup(item: UnderstoodItem): NutritionRecord | null {
  return item.foodId ? (allFoods.find((food) => food.id === item.foodId) ?? null) : null;
}

function normalize(value: string): string {
  return value.normalize('NFKC').toLocaleLowerCase().replace(/\s+/g, ' ').trim();
}

function createId(): string {
  return `lookup-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
