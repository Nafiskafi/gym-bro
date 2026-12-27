import { describe, expect, it } from 'vitest';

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
});
