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
  food_id: string | null;
  per100g_json: string | null;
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
  idempotencyKey?: string;
};

export type CustomFood = {
  id: string;
  name: string;
  source: 'user' | 'AI estimate';
  per100g: {
    kcal: number;
    protein: number;
    carbs: number;
    fat: number;
    fibre: number;
  };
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
            fat_grams, fibre_grams, nutrition_method, source_id, note,
            food_id, per100g_json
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
  const nutritionSource = sourceForFood(input.food);

  await db.withTransactionAsync(async () => {
    await ensureNutritionSource(db, nutritionSource, new Date().toISOString());
    await db.runAsync(
      `INSERT INTO food_entries (
        id, idempotency_key, food_name, entry_method, consumed_at, local_date,
        timezone_name, timezone_offset_minutes, meal_category, quantity_grams,
        quantity_unit, calories_kcal, protein_grams, carbohydrates_grams,
        fat_grams, fibre_grams, nutrition_method, source_id,
        portion_confidence, note, food_id, per100g_json, created_at, updated_at
      ) VALUES (?, ?, ?, 'manual', ?, ?, ?, ?, ?, ?, 'g', ?, ?, ?, ?, ?,
        'approximate', ?, NULL, NULL, ?, ?, ?, ?)`,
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
      nutritionSource.id,
      input.food.id,
      JSON.stringify({
        kcal: input.food.caloriesKcal,
        protein: input.food.proteinGrams,
        carbs: input.food.carbohydratesGrams,
        fat: input.food.fatGrams,
        fibre: input.food.fibreGrams,
      }),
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
  const nutritionSource = sourceForFood(input.food);
  const result = await db.runAsync(
    `UPDATE food_entries
        SET food_name = ?, quantity_grams = ?, meal_category = ?,
            calories_kcal = ?, protein_grams = ?, carbohydrates_grams = ?,
            fat_grams = ?, fibre_grams = ?, nutrition_method = 'approximate',
            source_id = ?, food_id = ?, per100g_json = ?, updated_at = ?
      WHERE id = ?`,
    input.food.name,
    input.quantityGrams,
    input.mealCategory,
    nutrition.caloriesKcal,
    nutrition.proteinGrams,
    nutrition.carbohydratesGrams,
    nutrition.fatGrams,
    nutrition.fibreGrams,
    nutritionSource.id,
    input.food.id,
    JSON.stringify({
      kcal: input.food.caloriesKcal,
      protein: input.food.proteinGrams,
      carbs: input.food.carbohydratesGrams,
      fat: input.food.fatGrams,
      fibre: input.food.fibreGrams,
    }),
    new Date().toISOString(),
    id,
  );
  if (result.changes !== 1) {
    throw new Error('This food entry no longer exists. Refresh and try again.');
  }
}

export async function addCustomFood(
  db: SQLiteDatabase,
  input: {
    name: string;
    per100g: CustomFood['per100g'];
    source?: CustomFood['source'];
  },
): Promise<CustomFood> {
  const normalizedName = input.name.normalize('NFKC').toLocaleLowerCase().trim();
  if (!normalizedName) throw new Error('Enter a food name.');
  const id = `custom-${createId()}`;
  const source = input.source ?? 'user';
  const now = new Date().toISOString();
  await db.runAsync(
    `INSERT INTO custom_foods (
      id, name, normalized_name, aliases_json, per100g_json, units_json,
      default_unit, source, created_at, updated_at
    ) VALUES (?, ?, ?, '[]', ?, '{"g":1}', 'g', ?, ?, ?)
    ON CONFLICT(normalized_name) DO UPDATE SET
      per100g_json = excluded.per100g_json,
      source = excluded.source,
      updated_at = excluded.updated_at`,
    id,
    input.name.trim(),
    normalizedName,
    JSON.stringify(input.per100g),
    source,
    now,
    now,
  );
  const row = await db.getFirstAsync<{ id: string }>(
    'SELECT id FROM custom_foods WHERE normalized_name = ?',
    normalizedName,
  );
  return {
    id: row?.id ?? id,
    name: input.name.trim(),
    per100g: input.per100g,
    source,
  };
}

export async function listCustomFoods(db: SQLiteDatabase): Promise<CustomFood[]> {
  const rows = await db.getAllAsync<{
    id: string;
    name: string;
    per100g_json: string;
    source: string;
  }>(`SELECT id, name, per100g_json, source FROM custom_foods ORDER BY name`);
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    per100g: JSON.parse(row.per100g_json) as CustomFood['per100g'],
    source: row.source === 'AI estimate' ? 'AI estimate' : 'user',
  }));
}

export async function addFoodEntries(
  db: SQLiteDatabase,
  inputs: NewFoodEntry[],
): Promise<string[]> {
  if (inputs.length === 0) throw new Error('Add at least one food.');
  const date = new Date();
  const ids: string[] = [];
  await db.withTransactionAsync(async () => {
    for (const input of inputs) {
      if (!Number.isFinite(input.quantityGrams) || input.quantityGrams <= 0) {
        throw new RangeError('Enter a food quantity greater than zero grams.');
      }
      const id = `entry-${createId()}`;
      ids.push(id);
      const idempotencyKey = input.idempotencyKey ?? id;
      const consumedAt = (input.date ?? date).toISOString();
      const localDate = localDateKey(input.date ?? date);
      const nutrition = calculateNutrition(input.food, input.quantityGrams);
      const nutritionSource = sourceForFood(input.food);
      await ensureNutritionSource(db, nutritionSource, consumedAt);
      await db.runAsync(
        `INSERT INTO food_entries (
          id, idempotency_key, food_name, entry_method, consumed_at, local_date,
          timezone_name, timezone_offset_minutes, meal_category, quantity_grams,
          quantity_unit, calories_kcal, protein_grams, carbohydrates_grams,
          fat_grams, fibre_grams, nutrition_method, source_id,
          portion_confidence, note, food_id, per100g_json, created_at, updated_at
        ) VALUES (?, ?, ?, 'manual', ?, ?, ?, ?, ?, ?, 'g', ?, ?, ?, ?, ?,
          'approximate', ?, NULL, NULL, ?, ?, ?, ?)`,
        id,
        idempotencyKey,
        input.food.name,
        consumedAt,
        localDate,
        Intl.DateTimeFormat().resolvedOptions().timeZone,
        (input.date ?? date).getTimezoneOffset(),
        input.mealCategory,
        input.quantityGrams,
        nutrition.caloriesKcal,
        nutrition.proteinGrams,
        nutrition.carbohydratesGrams,
        nutrition.fatGrams,
        nutrition.fibreGrams,
        nutritionSource.id,
        input.food.id,
        JSON.stringify({
          kcal: input.food.caloriesKcal,
          protein: input.food.proteinGrams,
          carbs: input.food.carbohydratesGrams,
          fat: input.food.fatGrams,
          fibre: input.food.fibreGrams,
        }),
        consumedAt,
        consumedAt,
      );
    }
  });
  return ids;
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

function sourceForFood(food: NutritionRecord): {
  id: string;
  name: string;
  providerKey: string;
} {
  return food.source === 'AI estimate'
    ? {
        id: 'ai-text-estimate',
        name: 'AI estimate',
        providerKey: 'gemini_api',
      }
    : {
        id: NUTRITION_SOURCE_ID,
        name: 'USDA FoodData Central offline catalogue',
        providerKey: 'usda_fdc',
      };
}

async function ensureNutritionSource(
  db: SQLiteDatabase,
  source: ReturnType<typeof sourceForFood>,
  createdAt: string,
): Promise<void> {
  await db.runAsync(
    `INSERT OR IGNORE INTO nutrition_sources
      (id, name, provider_key, reference_url, created_at)
     VALUES (?, ?, ?, NULL, ?)`,
    source.id,
    source.name,
    source.providerKey,
    createdAt,
  );
}
