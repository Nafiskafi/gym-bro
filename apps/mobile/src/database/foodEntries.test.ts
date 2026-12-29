import { afterEach, describe, expect, it } from 'vitest';

import {
  addCustomFood,
  addFoodEntry,
  customFoodRecord,
  deleteFoodEntry,
  entryFoodRecord,
  getFoodEntry,
  listCustomFoods,
  listFoodEntries,
  sumNutrition,
  updateFoodEntry,
} from './foodEntries';
import { clearFoodHistory, exportFoodHistoryCsv } from './export';
import { createSqliteTestDatabase } from './sqliteTestDb';
import { initializeDatabase } from './migrate';
import { starterFoods } from '@/nutrition/catalog';

const openDatabases: ReturnType<typeof createSqliteTestDatabase>[] = [];

afterEach(() => {
  for (const database of openDatabases.splice(0)) database.close();
});

async function createDatabase() {
  const database = createSqliteTestDatabase();
  openDatabases.push(database);
  await initializeDatabase(database.db);
  return database.db;
}

describe('local food entries', () => {
  it('persists food, quantities, meal category, and calculated nutrients', async () => {
    const db = await createDatabase();
    const rice = starterFoods.find((food) => food.name.toLowerCase().includes('rice'));
    if (!rice) throw new Error('Test food is missing.');

    await addFoodEntry(db, {
      food: rice,
      quantityGrams: 200,
      mealCategory: 'lunch',
      date: new Date(2026, 11, 25, 12, 0),
    });

    const entries = await listFoodEntries(db, '2026-12-25');
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      local_date: '2026-12-25',
      meal_category: 'lunch',
      quantity_grams: 200,
      nutrition_method: 'approximate',
      source_id: 'usda-fdc-offline-v1',
    });
    expect(entries[0].calories_kcal).toBeGreaterThanOrEqual(0);
    expect(entries[0].food_name.length).toBeGreaterThan(0);
  });

  it('updates and deletes entries so daily totals are recalculated from saved rows', async () => {
    const db = await createDatabase();
    const rice = starterFoods.find((food) => food.name.toLowerCase().includes('rice'));
    const egg = starterFoods.find((food) => food.name.toLowerCase().includes('egg'));
    if (!rice || !egg) throw new Error('Test food is missing.');
    const id = await addFoodEntry(db, {
      food: rice,
      quantityGrams: 100,
      mealCategory: 'breakfast',
    });

    await updateFoodEntry(db, id, {
      food: egg,
      quantityGrams: 50,
      mealCategory: 'snacks',
    });
    const updated = await listFoodEntries(db, new Date().toISOString().slice(0, 10));
    expect(updated).toHaveLength(1);
    expect(updated[0]).toMatchObject({
      meal_category: 'snacks',
      quantity_grams: 50,
    });
    expect(sumNutrition(updated).caloriesKcal).toBe(updated[0].calories_kcal);

    await deleteFoodEntry(db, id);
    expect(await listFoodEntries(db, updated[0].local_date)).toEqual([]);
    expect(
      sumNutrition(await listFoodEntries(db, updated[0].local_date)).caloriesKcal,
    ).toBe(0);
  });

  it('edits a food whose name contains commas without losing its nutrition', async () => {
    const db = await createDatabase();
    const food = starterFoods.find(({ name }) => name.split(',').length > 3);
    if (!food) throw new Error('Test food is missing.');
    const id = await addFoodEntry(db, {
      food,
      quantityGrams: 100,
      mealCategory: 'lunch',
    });
    const entry = await getFoodEntry(db, id);
    const saved = entry && entryFoodRecord(entry);
    if (!saved) throw new Error('Saved food is missing.');
    expect(saved).toMatchObject({ id: food.id, name: food.name });

    await updateFoodEntry(db, id, {
      food: saved,
      quantityGrams: 200,
      mealCategory: 'lunch',
    });
    expect(await getFoodEntry(db, id)).toMatchObject({
      food_name: food.name,
      calories_kcal: Math.round(food.caloriesKcal * 20) / 10,
      source_id: 'usda-fdc-offline-v1',
    });
  });

  it('labels the user’s own foods as theirs and protects them from AI estimates', async () => {
    const db = await createDatabase();
    const per100g = { kcal: 90, protein: 10, carbs: 8, fat: 2, fibre: 1 };
    const custom = await addCustomFood(db, { name: 'My shake', per100g });
    const id = await addFoodEntry(db, {
      food: customFoodRecord(custom),
      quantityGrams: 100,
      mealCategory: 'snacks',
    });
    expect((await getFoodEntry(db, id))?.source_id).toBe('user-entered');

    await addCustomFood(db, {
      name: 'my shake',
      per100g: { ...per100g, kcal: 300 },
      source: 'AI estimate',
    });
    expect(await listCustomFoods(db)).toMatchObject([{ source: 'user', per100g }]);
  });

  it('rejects invalid quantities before writing a database row', async () => {
    const db = await createDatabase();
    const rice = starterFoods.find((food) => food.name.toLowerCase().includes('rice'));
    if (!rice) throw new Error('Test food is missing.');

    await expect(
      addFoodEntry(db, {
        food: rice,
        quantityGrams: 0,
        mealCategory: 'lunch',
      }),
    ).rejects.toThrow(/greater than zero/);
    expect(await listFoodEntries(db, new Date().toISOString().slice(0, 10))).toEqual([]);
  });

  it('exports complete CSV history with escaped values and removes user data safely', async () => {
    const db = await createDatabase();
    const rice = starterFoods.find((food) => food.name.toLowerCase().includes('rice'));
    if (!rice) throw new Error('Test food is missing.');

    await addFoodEntry(db, {
      food: rice,
      quantityGrams: 100,
      mealCategory: 'lunch',
      date: new Date(2020, 0, 2, 12),
    });
    await db.runAsync('UPDATE food_entries SET food_name = ?', 'Rice, "plain"');
    await db.runAsync(
      "INSERT INTO preferences (key, value, updated_at) VALUES ('theme', 'dark', ?)",
      new Date().toISOString(),
    );

    const csv = await exportFoodHistoryCsv(db);
    expect(csv).toContain('2020-01-02');
    expect(csv).toContain('"Rice, ""plain"""');
    expect(csv).toContain('usda-fdc-offline-v1');

    await clearFoodHistory(db);
    expect(await listFoodEntries(db, '2020-01-02')).toEqual([]);
    expect(
      await db.getFirstAsync<{ value: string }>(
        "SELECT value FROM preferences WHERE key = 'theme'",
      ),
    ).toEqual({ value: 'dark' });
  });
});
