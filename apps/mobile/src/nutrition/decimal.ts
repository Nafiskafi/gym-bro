/** Reads what a person typed in a number box. Returns null when there is no number yet. */
export function parseDecimal(text: string): number | null {
  const value = Number.parseFloat(cleanDecimal(text));
  return Number.isFinite(value) ? value : null;
}

/** Keeps digits and one decimal point, and accepts a comma as the decimal point. */
export function cleanDecimal(text: string): string {
  const [whole, ...rest] = text
    .replaceAll(',', '.')
    .replace(/[^\d.]/g, '')
    .split('.');
  return rest.length > 0 ? `${whole}.${rest.join('')}` : whole;
}
