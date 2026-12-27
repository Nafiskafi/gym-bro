import { allFoods, type NutritionRecord } from './catalog';

export type ParsedFoodItem = {
  rawText: string;
  foodId: string | null;
  suggestionFoodId: string | null;
  quantity: number;
  unit: string;
  grams: number;
  confidence: 'high' | 'medium' | 'low';
};

const units: Record<string, string> = {
  plate: 'plate',
  thala: 'plate',
  cup: 'cup',
  kap: 'cup',
  bowl: 'bowl',
  bati: 'bowl',
  glass: 'glass',
  piece: 'piece',
  pcs: 'piece',
  ta: 'piece',
  ti: 'piece',
  spoon: 'spoon',
  chamoch: 'spoon',
  tablespoon: 'tablespoon',
  teaspoon: 'teaspoon',
  g: 'g',
  gram: 'g',
  grams: 'g',
  kg: 'kg',
  ml: 'ml',
};
const unitGrams: Record<string, number> = {
  plate: 250,
  cup: 160,
  bowl: 200,
  glass: 250,
  piece: 80,
  spoon: 15,
  tablespoon: 15,
  teaspoon: 5,
  g: 1,
  kg: 1000,
  ml: 1,
};
const numberWords: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  ek: 1,
  ekta: 1,
  dui: 2,
  duita: 2,
  tin: 3,
  char: 4,
  half: 0.5,
  adha: 0.5,
  der: 1.5,
  arai: 2.5,
};

function normalize(value: string): string {
  return value
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[()_,]/g, ' ')
    .replace(/s\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
function banglaDigits(value: string): string {
  return value.replace(/[০-৯]/g, (digit) => String('০১২৩৪৫৬৭৮৯'.indexOf(digit)));
}
function distance(a: string, b: string): number {
  const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      current[j] =
        a[i - 1] === b[j - 1]
          ? previous[j - 1]
          : Math.min(previous[j], current[j - 1], previous[j - 1]) + 1;
    }
    for (let j = 0; j < previous.length; j += 1) previous[j] = current[j];
  }
  return previous[b.length];
}
function matchFood(text: string): {
  food: NutritionRecord | null;
  suggestion: NutritionRecord | null;
  confidence: ParsedFoodItem['confidence'];
} {
  const target = normalize(text);
  if (!target) return { food: null, suggestion: null, confidence: 'low' };
  for (const food of allFoods) {
    if (normalize(food.name) === target) {
      return { food, suggestion: null, confidence: 'high' };
    }
  }
  for (const food of allFoods) {
    if (food.aliases.some((alias) => normalize(alias) === target)) {
      return { food, suggestion: null, confidence: 'high' };
    }
  }
  let best: NutritionRecord | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const food of allFoods) {
    for (const candidate of [food.name, ...food.aliases]) {
      const next = distance(target, normalize(candidate));
      if (next < bestDistance) {
        bestDistance = next;
        best = food;
      }
    }
  }
  if (best) {
    const shortest = Math.min(target.length, normalize(best.name).length);
    if (shortest >= 5 && bestDistance / shortest <= 0.12) {
      return { food: null, suggestion: best, confidence: 'medium' };
    }
  }
  return { food: null, suggestion: null, confidence: 'low' };
}
function parseNumberAndUnit(segment: string) {
  let text = banglaDigits(segment.trim());
  let quantity = 1;
  let unit = 'unknown';
  let size = 1;

  const fraction = text.match(/^(\d+)\s*\/\s*(\d+)\b/i);
  if (fraction) {
    quantity = Number(fraction[1]) / Number(fraction[2]);
    text = text.slice(fraction[0].length).trim();
  } else {
    const decimal = text.match(/^(\d+(?:\.\d+)?)\b/i);
    if (decimal) {
      quantity = Number(decimal[1]);
      text = text.slice(decimal[0].length).trim();
    } else {
      const word = text.match(/^([a-zA-Z]+)\b/);
      if (word && numberWords[word[1].toLocaleLowerCase()] !== undefined) {
        quantity = numberWords[word[1].toLocaleLowerCase()];
        text = text.slice(word[0].length).trim();
      }
    }
  }

  const sizeWord = text.match(/^(small|little|ektu|large|big|boro)\b\s*/i);
  if (sizeWord) {
    const key = sizeWord[1].toLocaleLowerCase();
    size = key === 'small' ? 0.75 : key === 'little' || key === 'ektu' ? 0.5 : 1.35;
    text = text.slice(sizeWord[0].length).trim();
  }

  const banglaUnit = text.match(
    /^(প্লেট|থালা|কাপ|বাটি|গ্লাস|টি|তা|গ্রাম|কেজি|মিলিলিটার)\s*/,
  );
  if (banglaUnit) {
    const key = banglaUnit[1];
    unit =
      key === 'প্লেট' || key === 'থালা'
        ? 'plate'
        : key === 'কাপ'
          ? 'cup'
          : key === 'বাটি'
            ? 'bowl'
            : key === 'গ্লাস'
              ? 'glass'
              : key === 'টি' || key === 'তা'
                ? 'piece'
                : key === 'গ্রাম'
                  ? 'g'
                  : key === 'কেজি'
                    ? 'kg'
                    : 'ml';
    text = text.slice(banglaUnit[0].length).trim();
  }

  const compact = text.match(/^(\d+(?:\.\d+)?)\s*(kg|g|ml)\b/i);
  if (compact) {
    quantity = Number(compact[1]);
    unit = compact[2].toLocaleLowerCase();
    text = text.slice(compact[0].length).trim();
  } else {
    const unitWord = text.match(/^([a-zA-Z]+)\b\s*/);
    if (unitWord) {
      const candidate = units[unitWord[1].toLocaleLowerCase()];
      if (candidate) {
        unit = candidate;
        text = text.slice(unitWord[0].length).trim();
      }
    }
  }
  return { quantity, unit, size, foodText: text };
}

export function parseCasualFoodText(text: string): ParsedFoodItem[] {
  const segments = text
    .replace(/[\n]+/g, ',')
    .replace(/\+/g, ',')
    .replace(/\s+(ar|and|with|আর|এবং)\s+/giu, ',')
    .split(',')
    .map((segment) => segment.trim())
    .filter(Boolean);
  return segments.map((segment) => {
    const parsed = parseNumberAndUnit(segment);
    const matched = matchFood(parsed.foodText);
    const food = matched.food;
    let grams: number;
    if (parsed.unit === 'unknown' && !food) {
      grams = 100 * parsed.quantity * parsed.size;
    } else if (parsed.unit === 'g') grams = parsed.quantity;
    else if (parsed.unit === 'kg') grams = parsed.quantity * 1000;
    else if (parsed.unit === 'ml') grams = parsed.quantity;
    else {
      const defaultUnit =
        parsed.unit === 'unknown' ? (food?.defaultUnit ?? 'g') : parsed.unit;
      grams =
        (food?.units[defaultUnit] ?? unitGrams[defaultUnit] ?? 100) *
        parsed.quantity *
        parsed.size;
    }
    return {
      rawText: segment,
      foodId: food?.id ?? null,
      suggestionFoodId: matched.suggestion?.id ?? null,
      quantity: parsed.quantity,
      unit: parsed.unit,
      grams: Math.round(grams * 10) / 10,
      confidence: matched.confidence,
    };
  });
}

export function needsOnlineFoodUnderstanding(items: ParsedFoodItem[]): boolean {
  return items.some((item) => item.foodId === null);
}
