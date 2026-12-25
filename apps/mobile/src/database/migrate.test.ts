import { describe, expect, it, vi } from 'vitest';
import type { SQLiteDatabase } from 'expo-sqlite';

import { DATABASE_VERSION, initializeDatabase } from './migrate';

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
});
