import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SQLiteDatabase } from 'expo-sqlite';

import { clearFoodHistory, exportFoodHistoryCsv } from '@/database/export';
import { listFoodEntries } from '@/database/foodEntries';
import { initializeDatabase } from '@/database/migrate';
import { createSqliteTestDatabase } from '@/database/sqliteTestDb';
import {
  confirmPendingFoodLookup,
  getPendingFoodLookup,
  listPendingFoodLookups,
  savePendingFoodLookup,
  savePendingPhoto,
  setOnlineLookupSettings,
  setPendingLookupError,
  setPhotoConsent,
} from '@/database/textLookup';
import { allFoods } from '@/nutrition/catalog';

import {
  pendingLookupStatus,
  processPendingLookups,
  rejectionDetail,
  type LookupDependencies,
} from './pendingLookups';
import { TextLookupError, type UnderstoodItem } from './textLookup';

const rice: UnderstoodItem = {
  name: allFoods[0].name,
  foodId: allFoods[0].id,
  estimatedGrams: 250,
  confidence: 'high',
  alternatives: [],
  per100g: null,
};

let database: ReturnType<typeof createSqliteTestDatabase>;
let db: SQLiteDatabase;
let deps: LookupDependencies & {
  understandImage: ReturnType<typeof vi.fn>;
  understandText: ReturnType<typeof vi.fn>;
};

beforeEach(async () => {
  database = createSqliteTestDatabase();
  db = database.db;
  await initializeDatabase(db);
  await setPhotoConsent(db, true);
  deps = {
    isOnline: async () => true,
    readKey: async () => 'owner-key',
    readPhoto: async (name) => `base64:${name}`,
    onChange: vi.fn(),
    understandImage: vi.fn(async () => [rice]),
    understandText: vi.fn(async () => [rice]),
  };
});

afterEach(() => database.close());

describe('waiting food queue', () => {
  it('keeps an offline photo without contacting Google, then finishes it once online', async () => {
    const id = await savePendingPhoto(db, 'meal.jpg');

    expect(
      await processPendingLookups(db, { ...deps, isOnline: async () => false }),
    ).toBe(true);
    expect(deps.understandImage).not.toHaveBeenCalled();
    const waiting = await getPendingFoodLookup(db, id);
    expect(waiting && pendingLookupStatus(waiting)).toContain('Waiting for internet');

    expect(await processPendingLookups(db, deps)).toBe(false);
    expect(deps.understandImage).toHaveBeenCalledWith(
      'base64:meal.jpg',
      allFoods,
      'owner-key',
    );
    expect(await getPendingFoodLookup(db, id)).toMatchObject({
      status: 'ready',
      last_error: null,
    });
  });

  it('never mixes up results of different photos', async () => {
    await savePendingPhoto(db, 'one.jpg');
    await savePendingPhoto(db, 'two.jpg');
    await processPendingLookups(db, deps);
    expect(deps.understandImage).toHaveBeenCalledTimes(2);
  });

  it('saves a reviewed photo on the day it was taken, and exports and clears it', async () => {
    const id = await savePendingPhoto(db, 'meal.jpg');
    const taken = new Date(2026, 0, 5, 23, 30);
    await db.runAsync(
      "UPDATE pending_food_lookups SET created_at = ?, local_date = '2026-01-05'",
      taken.toISOString(),
    );
    await processPendingLookups(db, deps);
    expect(await listPendingFoodLookups(db)).toHaveLength(1);

    await confirmPendingFoodLookup(
      db,
      id,
      [{ food: allFoods[0], quantityGrams: 250, mealCategory: 'other' }],
      'dinner',
    );
    expect(await listFoodEntries(db, '2026-01-05')).toMatchObject([
      { quantity_grams: 250, meal_category: 'dinner' },
    ]);
    expect(
      await db.getFirstAsync<{ entry_method: string }>(
        'SELECT entry_method FROM food_entries',
      ),
    ).toEqual({ entry_method: 'photo' });
    expect(await exportFoodHistoryCsv(db)).toContain('2026-01-05');
    expect(await listPendingFoodLookups(db)).toEqual([]);

    await clearFoodHistory(db);
    expect(await listFoodEntries(db, '2026-01-05')).toEqual([]);
  });

  it('keeps the waiting item when saving its entries fails', async () => {
    const id = await savePendingPhoto(db, 'meal.jpg');
    await processPendingLookups(db, deps);
    await expect(
      confirmPendingFoodLookup(db, id, [
        { food: allFoods[0], quantityGrams: 100, mealCategory: 'other' },
        { food: allFoods[0], quantityGrams: 0, mealCategory: 'other' },
      ]),
    ).rejects.toThrow(/greater than zero/);
    expect(await listPendingFoodLookups(db)).toHaveLength(1);
    expect(await exportFoodHistoryCsv(db)).not.toContain(allFoods[0].id);
  });

  it('sends nothing without consent or a key', async () => {
    const id = await savePendingPhoto(db, 'meal.jpg');
    await savePendingFoodLookup(db, 'mystery stew', 'lunch');
    await setPhotoConsent(db, false);
    expect(await processPendingLookups(db, deps)).toBe(false);

    await setPhotoConsent(db, true);
    await setOnlineLookupSettings(db, true, true);
    expect(await processPendingLookups(db, { ...deps, readKey: async () => null })).toBe(
      false,
    );
    expect(deps.understandImage).not.toHaveBeenCalled();
    expect(deps.understandText).not.toHaveBeenCalled();
    expect((await getPendingFoodLookup(db, id))?.last_error).toBe('off');
  });

  it('stops after a rate limit and asks to be run again', async () => {
    await savePendingPhoto(db, 'one.jpg');
    await savePendingPhoto(db, 'two.jpg');
    deps.understandImage.mockRejectedValue(new TextLookupError('rate-limit'));
    expect(await processPendingLookups(db, deps)).toBe(true);
    expect(deps.understandImage).toHaveBeenCalledOnce();
    for (const lookup of await listPendingFoodLookups(db)) {
      expect(lookup.last_error).toBe('rate-limit');
    }
  });

  it('retries an unusable answer once, then waits for the user', async () => {
    const id = await savePendingPhoto(db, 'meal.jpg');
    deps.understandImage.mockRejectedValue(new TextLookupError('invalid'));
    expect(await processPendingLookups(db, deps)).toBe(false);
    await processPendingLookups(db, deps);
    expect(deps.understandImage).toHaveBeenCalledTimes(2);

    await setPendingLookupError(db, id, null);
    deps.understandImage.mockResolvedValue([rice]);
    await processPendingLookups(db, deps);
    expect((await getPendingFoodLookup(db, id))?.status).toBe('ready');
  });

  it('does not resend what Google rejected, and keeps its explanation', async () => {
    const id = await savePendingPhoto(db, 'meal.jpg');
    deps.understandImage.mockRejectedValue(
      new TextLookupError('rejected', 'Schema is too complex.'),
    );
    expect(await processPendingLookups(db, deps)).toBe(false);
    await processPendingLookups(db, deps);
    expect(deps.understandImage).toHaveBeenCalledOnce();
    const lookup = await getPendingFoodLookup(db, id);
    expect(lookup && rejectionDetail(lookup)).toBe('Schema is too complex.');
  });

  it('finishes typed food and photos in one run even if one photo file is missing', async () => {
    await setOnlineLookupSettings(db, true, true);
    const photo = await savePendingPhoto(db, 'gone.jpg');
    const typed = await savePendingFoodLookup(db, 'mystery stew', 'lunch');
    await processPendingLookups(db, {
      ...deps,
      readPhoto: async () => {
        throw new Error('missing file');
      },
    });
    expect((await getPendingFoodLookup(db, photo))?.last_error).toBe('invalid');
    expect((await getPendingFoodLookup(db, typed))?.status).toBe('ready');
  });
});
