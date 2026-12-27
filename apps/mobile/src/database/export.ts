import type { SQLiteDatabase } from 'expo-sqlite';

import type { FoodEntry } from '@/database/foodEntries';

const columns = [
  'date',
  'consumed_at_iso',
  'meal',
  'food',
  'amount_g',
  'calories_kcal_estimate',
  'protein_g_estimate',
  'carbohydrates_g_estimate',
  'fat_g_estimate',
  'fibre_g_estimate',
  'nutrition_method',
  'source_id',
  'food_id',
  'per100g_json',
];

export async function exportFoodHistoryCsv(db: SQLiteDatabase): Promise<string> {
  const entries = await db.getAllAsync<FoodEntry>(
    `SELECT id, food_name, consumed_at, local_date, meal_category,
            quantity_grams, calories_kcal, protein_grams, carbohydrates_grams,
            fat_grams, fibre_grams, nutrition_method, source_id, note,
            food_id, per100g_json
       FROM food_entries
      ORDER BY local_date DESC, consumed_at DESC`,
  );
  const rows = entries.map((entry) => [
    entry.local_date,
    entry.consumed_at,
    entry.meal_category,
    entry.food_name,
    entry.quantity_grams,
    entry.calories_kcal,
    entry.protein_grams,
    entry.carbohydrates_grams,
    entry.fat_grams,
    entry.fibre_grams,
    entry.nutrition_method,
    entry.source_id,
    entry.food_id,
    entry.per100g_json,
  ]);
  return [columns, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
}

export async function clearFoodHistory(db: SQLiteDatabase): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM food_entries');
    await db.runAsync('DELETE FROM saved_meal_items');
    await db.runAsync('DELETE FROM saved_meals');
    await db.runAsync('DELETE FROM saved_foods');
    await db.runAsync('DELETE FROM daily_reports');
    await db.runAsync('DELETE FROM food_lookup_cache');
    await db.runAsync('DELETE FROM food_description_cache');
    await db.runAsync('DELETE FROM pending_food_lookups');
    await db.runAsync('DELETE FROM custom_foods');
  });
}

function csvCell(value: string | number | null): string {
  if (value === null) return '';
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
