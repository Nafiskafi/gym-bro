import { describe, expect, it, vi } from 'vitest';
import type { SQLiteDatabase } from 'expo-sqlite';

import { DATABASE_VERSION, initializeDatabase } from './migrate';
import { createSqliteTestDatabase } from './sqliteTestDb';

function makeDatabase(initialVersion = 0) {
  let userVersion = initialVersion;
  const statements: string[] = [];
  const db = {
    execAsync: vi.fn(async (sql: string) => {
      statements.push(sql);
      const versionMatch = sql.match(/PRAGMA user_version = (\d+)/);
      if (versionMatch) userVersion = Number(versionMatch[1]);
    }),
    getFirstAsync: vi.fn(async <T>() => ({ user_version: userVersion }) as T),
    withTransactionAsync: vi.fn(async (task: () => Promise<void>) => task()),
  } as unknown as SQLiteDatabase;

  return { db, statements, getUserVersion: () => userVersion };
}

describe('initializeDatabase', () => {
  it('creates the local-first schema and records its version in a transaction', async () => {
    const { db, statements, getUserVersion } = makeDatabase();

    await initializeDatabase(db);

    expect(db.withTransactionAsync).toHaveBeenCalledOnce();
    expect(getUserVersion()).toBe(DATABASE_VERSION);
    const schema = statements.join('\n');
    for (const table of [
      'nutrition_sources',
      'nutrition_records',
      'food_entries',
      'entry_ingredients',
      'saved_foods',
      'saved_meals',
      'daily_reports',
      'preferences',
      'custom_foods',
      'food_lookup_cache',
      'food_description_cache',
      'pending_food_lookups',
    ]) {
      expect(schema).toContain(`CREATE TABLE ${table}`);
    }
    expect(schema).toContain('idempotency_key TEXT UNIQUE');
    expect(schema).toContain('calories_kcal REAL,');
    expect(schema).not.toContain('calories_kcal REAL NOT NULL DEFAULT 0');
    expect(schema).toContain('CREATE INDEX food_entries_date_idx');
    expect(schema).toContain('REFERENCES food_entries(id) ON DELETE CASCADE');
  });

  it('does not rerun completed migrations', async () => {
    const { db, statements } = makeDatabase(DATABASE_VERSION);

    await initializeDatabase(db);

    expect(db.withTransactionAsync).not.toHaveBeenCalled();
    expect(statements).toHaveLength(1);
  });

  it('fails explicitly when the database schema is newer than this app', async () => {
    const { db } = makeDatabase(DATABASE_VERSION + 1);

    await expect(initializeDatabase(db)).rejects.toThrow(/newer than this app supports/);
    expect(db.withTransactionAsync).not.toHaveBeenCalled();
  });

  it('adds v2 tables and entry metadata columns for existing v1 databases', async () => {
    const { db, statements, getUserVersion } = makeDatabase(1);

    await initializeDatabase(db);

    expect(getUserVersion()).toBe(4);
    const schema = statements.join('\n');
    expect(schema).toContain('ALTER TABLE food_entries ADD COLUMN food_id TEXT');
    expect(schema).toContain('CREATE TABLE custom_foods');
    expect(schema).toContain('CREATE TABLE food_lookup_cache');
    expect(schema).toContain('CREATE TABLE pending_food_lookups');
    expect(schema).toContain('CREATE TABLE food_description_cache');
  });

  it('preserves existing rows in a real v1-to-current SQLite migration', async () => {
    const database = createSqliteTestDatabase();
    await database.db.execAsync(`
      PRAGMA user_version = 1;
      CREATE TABLE food_entries (
        id TEXT PRIMARY KEY NOT NULL,
        idempotency_key TEXT UNIQUE,
        food_name TEXT NOT NULL,
        entry_method TEXT NOT NULL,
        consumed_at TEXT NOT NULL,
        local_date TEXT NOT NULL,
        timezone_name TEXT,
        timezone_offset_minutes INTEGER,
        meal_category TEXT NOT NULL,
        quantity_grams REAL,
        quantity_unit TEXT,
        calories_kcal REAL,
        protein_grams REAL,
        carbohydrates_grams REAL,
        fat_grams REAL,
        fibre_grams REAL,
        nutrition_method TEXT NOT NULL,
        source_id TEXT,
        portion_confidence TEXT,
        note TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      INSERT INTO food_entries (
        id, food_name, entry_method, consumed_at, local_date, meal_category,
        quantity_grams, nutrition_method, created_at, updated_at
      ) VALUES (
        'old-entry', 'Old rice', 'manual', '2026-01-01T12:00:00Z',
        '2026-01-01', 'lunch', 200, 'approximate',
        '2026-01-01T12:00:00Z', '2026-01-01T12:00:00Z'
      );
    `);

    await initializeDatabase(database.db);
    const row = await database.db.getFirstAsync<{ food_name: string }>(
      'SELECT food_name FROM food_entries WHERE id = ?',
      'old-entry',
    );
    expect(row?.food_name).toBe('Old rice');
    const custom = await database.db.getFirstAsync<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='custom_foods'",
    );
    expect(custom?.name).toBe('custom_foods');
    const pending = await database.db.getFirstAsync<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='pending_food_lookups'",
    );
    expect(pending?.name).toBe('pending_food_lookups');
    database.close();
  });
});
