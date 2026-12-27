import { afterEach, describe, expect, it } from 'vitest';

import { listFoodEntries } from './foodEntries';
import {
  cacheUnderstoodDescription,
  confirmPendingFoodLookup,
  getCachedFoodDescription,
  getPendingFoodLookup,
  listPendingFoodLookups,
  savePendingFoodLookup,
} from './textLookup';
import { createSqliteTestDatabase } from './sqliteTestDb';
import { initializeDatabase } from './migrate';
import { allFoods, localDateKey } from '@/nutrition/catalog';
import type { UnderstoodItem } from '@/services/textLookup';

const databases: ReturnType<typeof createSqliteTestDatabase>[] = [];

afterEach(() => {
  for (const database of databases.splice(0)) database.close();
});

async function createDatabase() {
  const database = createSqliteTestDatabase();
  databases.push(database);
  await initializeDatabase(database.db);
  return database.db;
}

describe('food description cache and pending confirmation', () => {
  it('caches validated results and excludes pending estimates until explicit confirmation', async () => {
    const db = await createDatabase();
    const rice = allFoods.find((food) =>
      food.aliases.some((alias) => alias.toLocaleLowerCase() === 'rice'),
    );
    if (!rice) throw new Error('Test rice food is missing.');

    const description = '1 plate rice';
    const today = localDateKey(new Date());
    const items: UnderstoodItem[] = [
      {
        name: rice.name,
        foodId: rice.id,
        estimatedGrams: 250,
        confidence: 'high',
        alternatives: [],
        per100g: null,
      },
    ];
    const pendingId = await savePendingFoodLookup(db, description, 'lunch');

    expect(await listFoodEntries(db, today)).toEqual([]);
    expect(await getPendingFoodLookup(db, pendingId)).toMatchObject({
      status: 'pending',
      result_json: null,
    });

    await cacheUnderstoodDescription(db, description, items, pendingId);

    await expect(getCachedFoodDescription(db, '  1 PLATE RICE  ')).resolves.toEqual(
      items,
    );
    expect(await getPendingFoodLookup(db, pendingId)).toMatchObject({ status: 'ready' });
    expect(await listFoodEntries(db, today)).toEqual([]);

    await confirmPendingFoodLookup(
      db,
      pendingId,
      [{ food: rice, quantityGrams: 250, mealCategory: 'other' }],
      'snacks',
    );

    expect(await listPendingFoodLookups(db)).toEqual([]);
    expect(await listFoodEntries(db, today)).toMatchObject([
      { food_name: rice.name, meal_category: 'snacks', quantity_grams: 250 },
    ]);
  });
});
