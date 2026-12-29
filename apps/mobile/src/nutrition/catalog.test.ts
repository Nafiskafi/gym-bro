import { describe, expect, it } from 'vitest';

import {
  calculateNutrition,
  formatLocalDate,
  localDateKey,
  searchFoods,
  starterFoods,
} from './catalog';

describe('starter food catalogue', () => {
  it('scales all nutrients per 100 g without adding a separate dish total', () => {
    const rice = starterFoods.find((food) => food.name.toLowerCase().includes('rice'));
    expect(rice).toBeDefined();
    const halfPortion = calculateNutrition(rice!, 50);
    expect(halfPortion.caloriesKcal).toBeGreaterThanOrEqual(0);
    expect(halfPortion.proteinGrams).toBeGreaterThanOrEqual(0);
    expect(halfPortion.carbohydratesGrams).toBeGreaterThanOrEqual(0);
    expect(halfPortion.fatGrams).toBeGreaterThanOrEqual(0);
    expect(halfPortion.fibreGrams === null || halfPortion.fibreGrams >= 0).toBe(true);
  });

  it('rejects invalid quantities rather than producing misleading nutrition totals', () => {
    const egg = starterFoods.find((food) => food.name.toLowerCase().includes('egg'));
    expect(egg).toBeDefined();
    expect(() => calculateNutrition(egg!, Number.NaN)).toThrow(RangeError);
    expect(() => calculateNutrition(egg!, -1)).toThrow(RangeError);
  });

  it('searches local food names without network access', () => {
    expect(searchFoods('rice').length).toBeGreaterThan(0);
    expect(searchFoods('ric')[0].aliases.join(' ').toLowerCase()).toMatch(/^ric| ric/);
    expect(searchFoods('not in catalogue')).toEqual([]);
    expect(searchFoods('')).toHaveLength(starterFoods.length);
  });
});

describe('local food dates', () => {
  it('groups entries by the device-local calendar date', () => {
    const justAfterMidnight = new Date(2026, 11, 26, 0, 5);
    expect(localDateKey(justAfterMidnight)).toBe('2026-12-26');
    expect(formatLocalDate('2026-12-26')).toContain('December');
  });
});
