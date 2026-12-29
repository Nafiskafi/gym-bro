import type { SQLiteDatabase } from 'expo-sqlite';

export const DATABASE_VERSION = 4;

export async function initializeDatabase(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

  const version = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  if (version === null) {
    throw new Error('Could not read the SQLite schema version.');
  }
  if (version.user_version > DATABASE_VERSION) {
    throw new Error(
      `Database schema version ${version.user_version} is newer than this app supports (version ${DATABASE_VERSION}).`,
    );
  }
  if (version.user_version === DATABASE_VERSION) {
    return;
  }

  await db.withTransactionAsync(async () => {
    if (version.user_version < 1) {
      await db.execAsync(`
        CREATE TABLE nutrition_sources (
          id TEXT PRIMARY KEY NOT NULL,
          name TEXT NOT NULL,
          provider_key TEXT NOT NULL,
          reference_url TEXT,
          created_at TEXT NOT NULL
        );

        CREATE TABLE nutrition_records (
          id TEXT PRIMARY KEY NOT NULL,
          name TEXT NOT NULL,
          source_id TEXT REFERENCES nutrition_sources(id) ON DELETE SET NULL,
          reference_id TEXT,
          serving_basis TEXT NOT NULL DEFAULT 'per_100g',
          calories_kcal REAL,
          protein_grams REAL,
          carbohydrates_grams REAL,
          fat_grams REAL,
          fibre_grams REAL,
          is_estimate INTEGER NOT NULL DEFAULT 0 CHECK (is_estimate IN (0, 1)),
          created_at TEXT NOT NULL
        );
        CREATE INDEX nutrition_records_name_idx ON nutrition_records(name);

        CREATE TABLE food_entries (
          id TEXT PRIMARY KEY NOT NULL,
          idempotency_key TEXT UNIQUE,
          food_name TEXT NOT NULL,
          entry_method TEXT NOT NULL CHECK (entry_method IN ('photo', 'manual')),
          consumed_at TEXT NOT NULL,
          local_date TEXT NOT NULL,
          timezone_name TEXT,
          timezone_offset_minutes INTEGER,
          meal_category TEXT NOT NULL CHECK (
            meal_category IN ('breakfast', 'lunch', 'dinner', 'snacks', 'other')
          ),
          quantity_grams REAL,
          quantity_unit TEXT,
          calories_kcal REAL,
          protein_grams REAL,
          carbohydrates_grams REAL,
          fat_grams REAL,
          fibre_grams REAL,
          nutrition_method TEXT NOT NULL CHECK (
            nutrition_method IN ('ingredient_calculated', 'verified_food', 'approximate', 'unknown')
          ),
          source_id TEXT REFERENCES nutrition_sources(id) ON DELETE SET NULL,
          portion_confidence TEXT CHECK (
            portion_confidence IN ('high', 'moderate', 'low')
          ),
          note TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE INDEX food_entries_date_idx ON food_entries(local_date, consumed_at);
        CREATE INDEX food_entries_meal_idx ON food_entries(local_date, meal_category);

        CREATE TABLE entry_ingredients (
          id TEXT PRIMARY KEY NOT NULL,
          entry_id TEXT NOT NULL REFERENCES food_entries(id) ON DELETE CASCADE,
          nutrition_record_id TEXT REFERENCES nutrition_records(id) ON DELETE SET NULL,
          name TEXT NOT NULL,
          quantity_grams REAL NOT NULL CHECK (quantity_grams >= 0),
          minimum_grams REAL CHECK (minimum_grams >= 0),
          maximum_grams REAL CHECK (maximum_grams >= 0),
          confidence TEXT CHECK (confidence IN ('high', 'moderate', 'low')),
          evidence TEXT,
          calories_kcal REAL,
          protein_grams REAL,
          carbohydrates_grams REAL,
          fat_grams REAL,
          fibre_grams REAL
        );
        CREATE INDEX entry_ingredients_entry_idx ON entry_ingredients(entry_id);

        CREATE TABLE saved_foods (
          id TEXT PRIMARY KEY NOT NULL,
          name TEXT NOT NULL,
          quantity_grams REAL NOT NULL CHECK (quantity_grams >= 0),
          calories_kcal REAL,
          protein_grams REAL,
          carbohydrates_grams REAL,
          fat_grams REAL,
          fibre_grams REAL,
          source_id TEXT REFERENCES nutrition_sources(id) ON DELETE SET NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE INDEX saved_foods_name_idx ON saved_foods(name);

        CREATE TABLE saved_meals (
          id TEXT PRIMARY KEY NOT NULL,
          name TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE saved_meal_items (
          id TEXT PRIMARY KEY NOT NULL,
          saved_meal_id TEXT NOT NULL REFERENCES saved_meals(id) ON DELETE CASCADE,
          saved_food_id TEXT REFERENCES saved_foods(id) ON DELETE SET NULL,
          food_name TEXT NOT NULL,
          quantity_grams REAL NOT NULL CHECK (quantity_grams >= 0),
          position INTEGER NOT NULL
        );
        CREATE INDEX saved_meal_items_meal_idx ON saved_meal_items(saved_meal_id, position);

        CREATE TABLE daily_reports (
          local_date TEXT PRIMARY KEY NOT NULL,
          calories_kcal REAL,
          protein_grams REAL,
          carbohydrates_grams REAL,
          fat_grams REAL,
          fibre_grams REAL,
          generated_at TEXT NOT NULL,
          snapshot_json TEXT NOT NULL
        );

        CREATE TABLE preferences (
          key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);
    }

    if (version.user_version < 2) {
      await db.execAsync(`
        ALTER TABLE food_entries ADD COLUMN food_id TEXT;
        ALTER TABLE food_entries ADD COLUMN per100g_json TEXT;

        CREATE TABLE custom_foods (
          id TEXT PRIMARY KEY NOT NULL,
          name TEXT NOT NULL,
          normalized_name TEXT NOT NULL UNIQUE,
          aliases_json TEXT NOT NULL DEFAULT '[]',
          per100g_json TEXT NOT NULL,
          units_json TEXT NOT NULL DEFAULT '{"g":1}',
          default_unit TEXT NOT NULL DEFAULT 'g',
          source TEXT NOT NULL DEFAULT 'user',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE INDEX custom_foods_normalized_name_idx ON custom_foods(normalized_name);

        CREATE TABLE food_lookup_cache (
          normalized_name TEXT PRIMARY KEY NOT NULL,
          food_id TEXT,
          per100g_json TEXT NOT NULL,
          units_json TEXT NOT NULL DEFAULT '{"g":1}',
          default_unit TEXT NOT NULL DEFAULT 'g',
          source TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);
    }

    if (version.user_version < 3) {
      await db.execAsync(`
        CREATE TABLE food_description_cache (
          normalized_description TEXT PRIMARY KEY NOT NULL,
          description TEXT NOT NULL,
          result_json TEXT NOT NULL,
          created_at TEXT NOT NULL
        );

        CREATE TABLE pending_food_lookups (
          id TEXT PRIMARY KEY NOT NULL,
          description TEXT NOT NULL CHECK (length(description) <= 300),
          meal_category TEXT NOT NULL CHECK (
            meal_category IN ('breakfast', 'lunch', 'dinner', 'snacks', 'other')
          ),
          local_date TEXT NOT NULL,
          status TEXT NOT NULL CHECK (status IN ('pending', 'ready')),
          result_json TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE INDEX pending_food_lookups_date_idx
          ON pending_food_lookups(local_date, status);
      `);
    }

    if (version.user_version < 4) {
      // photo_file is set for queued photos; last_error explains why an item is waiting.
      await db.execAsync(`
        ALTER TABLE pending_food_lookups ADD COLUMN photo_file TEXT;
        ALTER TABLE pending_food_lookups ADD COLUMN last_error TEXT;
      `);
    }

    await db.execAsync(`PRAGMA user_version = ${DATABASE_VERSION};`);
  });
}
