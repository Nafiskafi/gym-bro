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
    const rice = starterFoods.find((food) => food.id === 'rice-cooked');
    expect(rice).toBeDefined();
    const halfPortion = calculateNutrition(rice!, 50);

    expect(halfPortion).toEqual({
      caloriesKcal: 65,
      proteinGrams: 1.4,
      carbohydratesGrams: 14.1,
      fatGrams: 0.2,
      fibreGrams: 0.2,
    });
  });

  it('rejects invalid quantities rather than producing misleading nutrition totals', () => {
    const egg = starterFoods.find((food) => food.id === 'egg-boiled');
    expect(egg).toBeDefined();
    expect(() => calculateNutrition(egg!, Number.NaN)).toThrow(RangeError);
    expect(() => calculateNutrition(egg!, -1)).toThrow(RangeError);
  });

  it('searches local food names without network access', () => {
    expect(searchFoods('rice').map((food) => food.id)).toEqual([
      'rice-cooked',
      'rice-brown-cooked',
    ]);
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
