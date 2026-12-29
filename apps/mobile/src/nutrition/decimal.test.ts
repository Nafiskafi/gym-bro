import { describe, expect, it } from 'vitest';

import { cleanDecimal, parseDecimal } from './decimal';

describe('decimal input', () => {
  it.each([
    ['1.', '1.', 1],
    ['1.5', '1.5', 1.5],
    ['1,5', '1.5', 1.5],
    ['1.2.3', '1.23', 1.23],
    ['-5', '5', 5],
    ['', '', null],
    ['.', '.', null],
  ])('reads "%s"', (typed, cleaned, value) => {
    expect(cleanDecimal(typed)).toBe(cleaned);
    expect(parseDecimal(typed)).toBe(value);
  });
});
