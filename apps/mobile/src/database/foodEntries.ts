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
  entryMethod?: 'photo' | 'manual';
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

const AI_SOURCE_ID = 'ai-text-estimate';
const USER_SOURCE_ID = 'user-entered';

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

export async function getFoodEntry(
  db: SQLiteDatabase,
  id: string,
): Promise<FoodEntry | null> {
  return db.getFirstAsync<FoodEntry>(
    `SELECT id, food_name, consumed_at, local_date, meal_category,
            quantity_grams, calories_kcal, protein_grams, carbohydrates_grams,
            fat_grams, fibre_grams, nutrition_method, source_id, note,
            food_id, per100g_json
       FROM food_entries
      WHERE id = ?`,
    id,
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
  const [id] = await addFoodEntries(db, [input]);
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
  await ensureNutritionSource(db, nutritionSource, new Date().toISOString());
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
      updated_at = excluded.updated_at
    WHERE custom_foods.source <> 'user' OR excluded.source = 'user'`,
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
  let ids: string[] = [];
  await db.withTransactionAsync(async () => {
    ids = await insertFoodEntries(db, inputs);
  });
  return ids;
}

/** Inserts entries without opening a transaction. Callers must already be inside one. */
export async function insertFoodEntries(
  db: SQLiteDatabase,
  inputs: NewFoodEntry[],
): Promise<string[]> {
  if (inputs.length === 0) throw new Error('Add at least one food.');
  const date = new Date();
  const ids: string[] = [];
  for (const input of inputs) {
    if (!Number.isFinite(input.quantityGrams) || input.quantityGrams <= 0) {
      throw new RangeError('Enter a food quantity greater than zero grams.');
    }
    const id = createId();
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
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'g', ?, ?, ?, ?, ?,
          'approximate', ?, NULL, NULL, ?, ?, ?, ?)`,
      id,
      idempotencyKey,
      input.food.name,
      input.entryMethod ?? 'manual',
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
  return ids;
}

export async function deleteFoodEntry(db: SQLiteDatabase, id: string): Promise<void> {
  const result = await db.runAsync('DELETE FROM food_entries WHERE id = ?', id);
  if (result.changes !== 1) {
    throw new Error('This food entry was not found. Refresh and try again.');
  }
}

export function customFoodRecord(custom: CustomFood): NutritionRecord {
  return snapshotRecord(custom.id, custom.name, custom.source, {
    ...custom.per100g,
  });
}

/** Rebuilds the food an entry was saved with, so editing never depends on re-reading its name. */
export function entryFoodRecord(entry: FoodEntry): NutritionRecord | null {
  const source =
    entry.source_id === AI_SOURCE_ID
      ? 'AI estimate'
      : entry.source_id === USER_SOURCE_ID
        ? 'user'
        : 'usda';
  const id = entry.food_id ?? `entry-food-${entry.id}`;
  if (entry.per100g_json) {
    return snapshotRecord(
      id,
      entry.food_name,
      source,
      JSON.parse(entry.per100g_json) as Per100g,
    );
  }
  if (!entry.quantity_grams || entry.calories_kcal === null) return null;
  const scale = 100 / entry.quantity_grams;
  return snapshotRecord(id, entry.food_name, source, {
    kcal: entry.calories_kcal * scale,
    protein: (entry.protein_grams ?? 0) * scale,
    carbs: (entry.carbohydrates_grams ?? 0) * scale,
    fat: (entry.fat_grams ?? 0) * scale,
    fibre: entry.fibre_grams === null ? null : entry.fibre_grams * scale,
  });
}

type Per100g = Omit<CustomFood['per100g'], 'fibre'> & { fibre: number | null };

function snapshotRecord(
  id: string,
  name: string,
  source: string,
  per100g: Per100g,
): NutritionRecord {
  return {
    id,
    name,
    basis: 'generic-food',
    caloriesKcal: per100g.kcal,
    proteinGrams: per100g.protein,
    carbohydratesGrams: per100g.carbs,
    fatGrams: per100g.fat,
    fibreGrams: per100g.fibre,
    isEstimate: true,
    aliases: [name],
    units: { g: 1 },
    defaultUnit: 'g',
    source,
    per100gSourceId: source,
  };
}

function createId(): string {
  return `entry-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function sourceForFood(food: NutritionRecord): {
  id: string;
  name: string;
  providerKey: string;
} {
  if (food.source === 'AI estimate') {
    return { id: AI_SOURCE_ID, name: 'AI estimate', providerKey: 'gemini_api' };
  }
  if (food.source === 'user') {
    return { id: USER_SOURCE_ID, name: 'Entered by you', providerKey: 'user' };
  }
  return {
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
