import { describe, expect, it } from 'vitest';

import { allFoods, calculateNutrition, findFoodById } from './catalog';
import { needsOnlineFoodUnderstanding, parseCasualFoodText } from './parse';

describe('casual food parser', () => {
  it('parses 1 plate rice', () => {
    expect(parseCasualFoodText('1 plate rice')[0]).toMatchObject({
      unit: 'plate',
      grams: 250,
    });
  });
  it('parses 2 shingara', () => {
    expect(parseCasualFoodText('2 shingara')[0].grams).toBe(120);
  });
  it('parses dudh cha', () => {
    expect(parseCasualFoodText('dudh cha')[0].grams).toBe(150);
  });
  it('parses 2 roti and 1 egg', () => {
    expect(parseCasualFoodText('2 roti and 1 egg')).toHaveLength(2);
  });
  it('parses half plate biryani', () => {
    expect(parseCasualFoodText('half plate biryani')[0].grams).toBe(125);
  });
  it('parses Bangla digits', () => {
    expect(parseCasualFoodText('১ প্লেট ভাত')[0].grams).toBe(250);
  });
  it('parses Banglish bowl dal', () => {
    expect(parseCasualFoodText('ek bati dal')[0].grams).toBe(200);
  });
  it('parses explicit grams', () => {
    expect(parseCasualFoodText('200g chicken')[0].grams).toBe(200);
  });
  it('parses singara and cup cha', () => {
    const items = parseCasualFoodText('2 singara ar 1 cup cha');
    expect(items).toHaveLength(2);
    expect(items[0].grams).toBeGreaterThan(0);
    expect(items[1].grams).toBe(160);
  });

  it('does not accept gibberish silently', () => {
    const [item] = parseCasualFoodText('gibberish');
    expect(item.foodId).toBeNull();
    expect(item.confidence).toBe('low');
  });

  it('only auto-accepts exact local names or aliases', () => {
    for (const text of ['asdfgh', 'mango', '1 plate rice']) {
      const [item] = parseCasualFoodText(text);
      if (text === 'asdfgh') expect(item.foodId).toBeNull();
      else expect(item.foodId).not.toBeNull();
    }
    const [unknown] = parseCasualFoodText('asdfgh');
    expect(unknown.grams).not.toBeLessThanOrEqual(3);
  });

  it.each([
    ['1 plate rice', [300, 360]],
    ['2 roti and 1 egg', [250, 380]],
    ['2 shingara', [250, 600]],
    ['dudh cha', [40, 120]],
    ['200g chicken', [150, 400]],
  ])('matches "%s" locally and returns a plausible kcal range', (text, range) => {
    const items = parseCasualFoodText(text);
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((item) => item.foodId !== null)).toBe(true);
    const calories = items.reduce((sum, item) => {
      if (!item.foodId) return sum;
      const food = findFoodById(item.foodId);
      return sum + (food ? calculateNutrition(food, item.grams).caloriesKcal : 0);
    }, 0);
    expect(calories).toBeGreaterThanOrEqual(range[0]);
    expect(calories).toBeLessThanOrEqual(range[1]);
  });

  it.each(['1/0 rice', '0/0 rice'])('never returns unusable grams for "%s"', (text) => {
    for (const item of parseCasualFoodText(text)) {
      expect(Number.isFinite(item.grams)).toBe(true);
    }
  });

  it('separates the food name from its amount', () => {
    expect(parseCasualFoodText('2 my shake')[0]).toMatchObject({
      foodText: 'my shake',
      quantity: 2,
    });
  });

  it('does not auto-accept fuzzy suggestions', () => {
    const [item] = parseCasualFoodText('mangoo');
    expect(item.foodId).toBeNull();
  });

  it.each([
    ['mango', [{ alias: 'mango', grams: 200, kcal: 120 }]],
    ['milk', [{ alias: 'milk', grams: 250, kcal: 150 }]],
    ['banana', [{ alias: 'banana', grams: 118, kcal: 114.5 }]],
    ['paratha', [{ alias: 'paratha', grams: 80, kcal: 260.8 }]],
    ['piyaju', [{ alias: 'piyaju', grams: 60, kcal: 162.4 }]],
    ['daal', [{ alias: 'daal', grams: 200, kcal: 232 }]],
    ['ekta dim', [{ alias: 'dim', grams: 50, kcal: 71.5 }]],
    [
      'duita ruti ar daal',
      [
        { alias: 'ruti', grams: 80, kcal: 237.6 },
        { alias: 'daal', grams: 200, kcal: 232 },
      ],
    ],
    [
      'rice with dal',
      [
        { alias: 'rice', grams: 250, kcal: 325 },
        { alias: 'dal', grams: 200, kcal: 232 },
      ],
    ],
  ])('matches "%s" offline with expected foods, grams and kcal', (text, expected) => {
    const items = parseCasualFoodText(text);
    expect(items).toHaveLength(expected.length);
    expect(
      items.map((item, index) => {
        expect(item.foodId).not.toBeNull();
        const food = findFoodById(item.foodId ?? '');
        expect(food).toBeDefined();
        expect(food?.aliases.map((alias) => alias.toLocaleLowerCase())).toContain(
          expected[index].alias,
        );
        return {
          alias: expected[index].alias,
          grams: item.grams,
          kcal: food ? calculateNutrition(food, item.grams).caloriesKcal : null,
        };
      }),
    ).toEqual(expected);
  });

  it('gives every food a useful default portion and mango one whole fruit', () => {
    expect(
      allFoods.every(
        (food) =>
          Number.isFinite(food.units[food.defaultUnit]) &&
          food.units[food.defaultUnit] > 1,
      ),
    ).toBe(true);
    expect(parseCasualFoodText('mango')[0].grams).toBe(200);
  });

  it('keeps failed local matches eligible for online understanding', () => {
    expect(needsOnlineFoodUnderstanding(parseCasualFoodText('mangoo'))).toBe(true);
    expect(
      needsOnlineFoodUnderstanding(parseCasualFoodText('fried triangle snack')),
    ).toBe(true);
    expect(needsOnlineFoodUnderstanding(parseCasualFoodText('mango'))).toBe(false);
    expect(needsOnlineFoodUnderstanding(parseCasualFoodText('rice with dal'))).toBe(
      false,
    );
  });
});
