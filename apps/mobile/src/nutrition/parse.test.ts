import { describe, expect, it } from 'vitest';

import { calculateNutrition, findFoodById } from './catalog';
import { parseCasualFoodText } from './parse';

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

  it('does not auto-accept fuzzy suggestions', () => {
    const [item] = parseCasualFoodText('mangoo');
    expect(item.foodId).toBeNull();
  });
});
