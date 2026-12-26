import { afterEach, describe, expect, it } from 'vitest';

import {
  addFoodEntry,
  deleteFoodEntry,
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
    const rice = starterFoods.find((food) => food.id === 'rice-cooked');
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
      food_name: 'Cooked white rice',
      local_date: '2026-12-25',
      meal_category: 'lunch',
      quantity_grams: 200,
      calories_kcal: 260,
      protein_grams: 5.4,
      carbohydrates_grams: 56.4,
      fat_grams: 0.6,
      fibre_grams: 0.8,
      nutrition_method: 'approximate',
      source_id: 'gym-bro-starter-estimates-v1',
    });
  });

  it('updates and deletes entries so daily totals are recalculated from saved rows', async () => {
    const db = await createDatabase();
    const rice = starterFoods.find((food) => food.id === 'rice-cooked');
    const egg = starterFoods.find((food) => food.id === 'egg-boiled');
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
      food_name: 'Boiled egg',
      meal_category: 'snacks',
      quantity_grams: 50,
      calories_kcal: 77.5,
    });
    expect(sumNutrition(updated).caloriesKcal).toBe(77.5);

    await deleteFoodEntry(db, id);
    expect(await listFoodEntries(db, updated[0].local_date)).toEqual([]);
    expect(
      sumNutrition(await listFoodEntries(db, updated[0].local_date)).caloriesKcal,
    ).toBe(0);
  });

  it('rejects invalid quantities before writing a database row', async () => {
    const db = await createDatabase();
    const rice = starterFoods.find((food) => food.id === 'rice-cooked');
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
    const rice = starterFoods.find((food) => food.id === 'rice-cooked');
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
    expect(csv).toContain('gym-bro-starter-estimates-v1');

    await clearFoodHistory(db);
    expect(await listFoodEntries(db, '2020-01-02')).toEqual([]);
    expect(
      await db.getFirstAsync<{ value: string }>(
        "SELECT value FROM preferences WHERE key = 'theme'",
      ),
    ).toEqual({ value: 'dark' });
  });
});
