import foodsData from './data/foods.json';

export type NutritionRecord = {
  id: string;
  name: string;
  basis: 'generic-food' | 'dish-estimate';
  caloriesKcal: number;
  proteinGrams: number;
  carbohydratesGrams: number;
  fatGrams: number;
  fibreGrams: number | null;
  isEstimate: true;
  aliases: string[];
  units: Record<string, number>;
  defaultUnit: string;
  source: string;
  per100gSourceId: string;
};

type FoodJson = {
  id: string;
  name: string;
  aliases: string[];
  per100g: {
    kcal: number;
    protein: number;
    carbs: number;
    fat: number;
    fibre: number | null;
  };
  units: Record<string, number>;
  defaultUnit: string;
  source: string;
  recipe?: { foodId: string; grams: number }[];
  cookedWeight?: number;
};

export const NUTRITION_SOURCE_ID = 'usda-fdc-offline-v1';

export const allFoods: NutritionRecord[] = (foodsData as unknown as FoodJson[]).map(
  (food) => ({
    id: food.id,
    name: food.name,
    basis: food.source === 'recipe' ? 'dish-estimate' : 'generic-food',
    caloriesKcal: food.per100g.kcal,
    proteinGrams: food.per100g.protein,
    carbohydratesGrams: food.per100g.carbs,
    fatGrams: food.per100g.fat,
    fibreGrams: food.per100g.fibre,
    isEstimate: true,
    aliases: food.aliases,
    units: food.units,
    defaultUnit: food.defaultUnit,
    source: food.source,
    per100gSourceId: food.source,
  }),
);

export const starterFoods = allFoods;

export function findFoodById(foodId: string): NutritionRecord | undefined {
  return allFoods.find((food) => food.id === foodId);
}

export function findFoodByName(name: string): NutritionRecord | undefined {
  const target = normalize(name);
  if (!target) return undefined;
  return (
    allFoods.find((food) => normalize(food.name) === target) ??
    allFoods.find((food) => food.aliases.some((alias) => normalize(alias) === target))
  );
}

export function searchFoods(query: string): NutritionRecord[] {
  const normalized = normalize(query);
  if (!normalized) return allFoods;
  // Names that start with the query come first: "ric" should offer rice before flour.
  const starts: NutritionRecord[] = [];
  const contains: NutritionRecord[] = [];
  for (const food of allFoods) {
    const names = [food.name, ...food.aliases].map(normalize);
    if (names.some((name) => name.startsWith(normalized))) starts.push(food);
    else if (names.some((name) => name.includes(normalized))) contains.push(food);
  }
  return [...starts, ...contains];
}

export function calculateNutrition(
  food: NutritionRecord,
  quantityGrams: number,
): Omit<
  NutritionRecord,
  | 'id'
  | 'name'
  | 'basis'
  | 'isEstimate'
  | 'aliases'
  | 'units'
  | 'defaultUnit'
  | 'source'
  | 'per100gSourceId'
> {
  if (!Number.isFinite(quantityGrams) || quantityGrams < 0) {
    throw new RangeError('Food quantity must be a non-negative number of grams.');
  }
  const portion = quantityGrams / 100;
  return {
    caloriesKcal: round(food.caloriesKcal * portion),
    proteinGrams: round(food.proteinGrams * portion),
    carbohydratesGrams: round(food.carbohydratesGrams * portion),
    fatGrams: round(food.fatGrams * portion),
    fibreGrams: food.fibreGrams === null ? null : round(food.fibreGrams * portion),
  };
}

export function localDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatLocalDate(dateKey: string): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(new Date(year, month - 1, day, 12));
}

export function normalize(value: string): string {
  return value
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[()_,]/g, ' ')
    .replace(/s\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function round(value: number): number {
  return Math.round((value + Number.EPSILON) * 10) / 10;
}
