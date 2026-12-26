import type { SQLiteDatabase } from 'expo-sqlite';

import {
  calculateNutrition,
  localDateKey,
  NUTRITION_SOURCE_ID,
  type NutritionRecord,
} from '@/nutrition/catalog';

export type MealCategory = 'breakfast' | 'lunch' | 'dinner' | 'snacks' | 'other';

export type FoodEntry = {
  id: string;
  food_name: string;
  consumed_at: string;
  local_date: string;
  meal_category: MealCategory;
  quantity_grams: number;
  calories_kcal: number | null;
  protein_grams: number | null;
  carbohydrates_grams: number | null;
  fat_grams: number | null;
  fibre_grams: number | null;
  nutrition_method: string;
  source_id: string | null;
  note: string | null;
};

export type NutritionTotals = {
  caloriesKcal: number;
  proteinGrams: number;
  carbohydratesGrams: number;
  fatGrams: number;
  fibreGrams: number;
};

export type NewFoodEntry = {
  food: NutritionRecord;
  quantityGrams: number;
  mealCategory: MealCategory;
  date?: Date;
};

const emptyTotals = (): NutritionTotals => ({
  caloriesKcal: 0,
  proteinGrams: 0,
  carbohydratesGrams: 0,
  fatGrams: 0,
  fibreGrams: 0,
});

export async function listFoodEntries(
  db: SQLiteDatabase,
  dateKey: string,
): Promise<FoodEntry[]> {
  return db.getAllAsync<FoodEntry>(
    `SELECT id, food_name, consumed_at, local_date, meal_category,
            quantity_grams, calories_kcal, protein_grams, carbohydrates_grams,
            fat_grams, fibre_grams, nutrition_method, source_id, note
       FROM food_entries
      WHERE local_date = ?
      ORDER BY consumed_at DESC`,
    dateKey,
  );
}

export async function listFoodEntryDates(db: SQLiteDatabase): Promise<string[]> {
  const rows = await db.getAllAsync<{ local_date: string }>(
    `SELECT DISTINCT local_date
       FROM food_entries
      ORDER BY local_date DESC
      LIMIT 90`,
  );
  return rows.map(({ local_date }) => local_date);
}

export function sumNutrition(entries: FoodEntry[]): NutritionTotals {
  return entries.reduce<NutritionTotals>(
    (totals, entry) => ({
      caloriesKcal: totals.caloriesKcal + (entry.calories_kcal ?? 0),
      proteinGrams: totals.proteinGrams + (entry.protein_grams ?? 0),
      carbohydratesGrams: totals.carbohydratesGrams + (entry.carbohydrates_grams ?? 0),
      fatGrams: totals.fatGrams + (entry.fat_grams ?? 0),
      fibreGrams: totals.fibreGrams + (entry.fibre_grams ?? 0),
    }),
    emptyTotals(),
  );
}

export async function addFoodEntry(
  db: SQLiteDatabase,
  input: NewFoodEntry,
): Promise<string> {
  if (!Number.isFinite(input.quantityGrams) || input.quantityGrams <= 0) {
    throw new RangeError('Enter a food quantity greater than zero grams.');
  }
  const date = input.date ?? new Date();
  const consumedAt = date.toISOString();
  const localDate = localDateKey(date);
  const id = createId();
  const nutrition = calculateNutrition(input.food, input.quantityGrams);

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT OR IGNORE INTO nutrition_sources
        (id, name, provider_key, reference_url, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      NUTRITION_SOURCE_ID,
      'GYM BRO starter estimates',
      'gym_bro_estimate',
      null,
      new Date().toISOString(),
    );
    await db.runAsync(
      `INSERT INTO food_entries (
        id, idempotency_key, food_name, entry_method, consumed_at, local_date,
        timezone_name, timezone_offset_minutes, meal_category, quantity_grams,
        quantity_unit, calories_kcal, protein_grams, carbohydrates_grams,
        fat_grams, fibre_grams, nutrition_method, source_id,
        portion_confidence, note, created_at, updated_at
      ) VALUES (?, ?, ?, 'manual', ?, ?, ?, ?, ?, ?, 'g', ?, ?, ?, ?, ?,
        'approximate', ?, NULL, NULL, ?, ?)`,
      id,
      id,
      input.food.name,
      consumedAt,
      localDate,
      Intl.DateTimeFormat().resolvedOptions().timeZone,
      date.getTimezoneOffset(),
      input.mealCategory,
      input.quantityGrams,
      nutrition.caloriesKcal,
      nutrition.proteinGrams,
      nutrition.carbohydratesGrams,
      nutrition.fatGrams,
      nutrition.fibreGrams,
      NUTRITION_SOURCE_ID,
      consumedAt,
      consumedAt,
    );
  });

  return id;
}

export async function updateFoodEntry(
  db: SQLiteDatabase,
  id: string,
  input: Omit<NewFoodEntry, 'date'>,
): Promise<void> {
  if (!Number.isFinite(input.quantityGrams) || input.quantityGrams <= 0) {
    throw new RangeError('Enter a food quantity greater than zero grams.');
  }
  const nutrition = calculateNutrition(input.food, input.quantityGrams);
  const result = await db.runAsync(
    `UPDATE food_entries
        SET food_name = ?, quantity_grams = ?, meal_category = ?,
            calories_kcal = ?, protein_grams = ?, carbohydrates_grams = ?,
            fat_grams = ?, fibre_grams = ?, nutrition_method = 'approximate',
            source_id = ?, updated_at = ?
      WHERE id = ?`,
    input.food.name,
    input.quantityGrams,
    input.mealCategory,
    nutrition.caloriesKcal,
    nutrition.proteinGrams,
    nutrition.carbohydratesGrams,
    nutrition.fatGrams,
    nutrition.fibreGrams,
    NUTRITION_SOURCE_ID,
    new Date().toISOString(),
    id,
  );
  if (result.changes !== 1) {
    throw new Error('This food entry no longer exists. Refresh and try again.');
  }
}

export async function deleteFoodEntry(db: SQLiteDatabase, id: string): Promise<void> {
  const result = await db.runAsync('DELETE FROM food_entries WHERE id = ?', id);
  if (result.changes !== 1) {
    throw new Error('This food entry was not found. Refresh and try again.');
  }
}

export function nutritionForEntry(
  entry: FoodEntry,
  nutrient: keyof NutritionTotals,
): number {
  switch (nutrient) {
    case 'caloriesKcal':
      return entry.calories_kcal ?? 0;
    case 'proteinGrams':
      return entry.protein_grams ?? 0;
    case 'carbohydratesGrams':
      return entry.carbohydrates_grams ?? 0;
    case 'fatGrams':
      return entry.fat_grams ?? 0;
    case 'fibreGrams':
      return entry.fibre_grams ?? 0;
  }
}

function createId(): string {
  return `entry-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}
