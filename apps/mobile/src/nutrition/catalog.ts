export type NutritionRecord = {
  id: string;
  name: string;
  basis: 'generic-food' | 'dish-estimate';
  caloriesKcal: number;
  proteinGrams: number;
  carbohydratesGrams: number;
  fatGrams: number;
  fibreGrams: number;
  isEstimate: true;
};

export const NUTRITION_SOURCE_ID = 'gym-bro-starter-estimates-v1';

export const starterFoods: NutritionRecord[] = [
  {
    id: 'rice-cooked',
    name: 'Cooked white rice',
    basis: 'generic-food',
    caloriesKcal: 130,
    proteinGrams: 2.7,
    carbohydratesGrams: 28.2,
    fatGrams: 0.3,
    fibreGrams: 0.4,
    isEstimate: true,
  },
  {
    id: 'rice-brown-cooked',
    name: 'Cooked brown rice',
    basis: 'generic-food',
    caloriesKcal: 123,
    proteinGrams: 2.7,
    carbohydratesGrams: 25.6,
    fatGrams: 1,
    fibreGrams: 1.6,
    isEstimate: true,
  },
  {
    id: 'egg-boiled',
    name: 'Boiled egg',
    basis: 'generic-food',
    caloriesKcal: 155,
    proteinGrams: 12.6,
    carbohydratesGrams: 1.1,
    fatGrams: 10.6,
    fibreGrams: 0,
    isEstimate: true,
  },
  {
    id: 'banana',
    name: 'Banana',
    basis: 'generic-food',
    caloriesKcal: 89,
    proteinGrams: 1.1,
    carbohydratesGrams: 22.8,
    fatGrams: 0.3,
    fibreGrams: 2.6,
    isEstimate: true,
  },
  {
    id: 'lentils-cooked',
    name: 'Cooked lentils (dal)',
    basis: 'generic-food',
    caloriesKcal: 116,
    proteinGrams: 9,
    carbohydratesGrams: 20.1,
    fatGrams: 0.4,
    fibreGrams: 7.9,
    isEstimate: true,
  },
  {
    id: 'roti',
    name: 'Roti (plain)',
    basis: 'dish-estimate',
    caloriesKcal: 297,
    proteinGrams: 9.8,
    carbohydratesGrams: 55.7,
    fatGrams: 3.7,
    fibreGrams: 7.4,
    isEstimate: true,
  },
  {
    id: 'paratha',
    name: 'Paratha',
    basis: 'dish-estimate',
    caloriesKcal: 326,
    proteinGrams: 7.5,
    carbohydratesGrams: 45,
    fatGrams: 12,
    fibreGrams: 3,
    isEstimate: true,
  },
  {
    id: 'chicken-curry',
    name: 'Chicken curry',
    basis: 'dish-estimate',
    caloriesKcal: 165,
    proteinGrams: 16,
    carbohydratesGrams: 5,
    fatGrams: 9,
    fibreGrams: 1,
    isEstimate: true,
  },
  {
    id: 'fish-curry',
    name: 'Fish curry',
    basis: 'dish-estimate',
    caloriesKcal: 135,
    proteinGrams: 15,
    carbohydratesGrams: 4,
    fatGrams: 7,
    fibreGrams: 0.5,
    isEstimate: true,
  },
  {
    id: 'vegetable-curry',
    name: 'Mixed vegetable curry',
    basis: 'dish-estimate',
    caloriesKcal: 90,
    proteinGrams: 3,
    carbohydratesGrams: 12,
    fatGrams: 4,
    fibreGrams: 4,
    isEstimate: true,
  },
  {
    id: 'khichuri',
    name: 'Khichuri',
    basis: 'dish-estimate',
    caloriesKcal: 145,
    proteinGrams: 5,
    carbohydratesGrams: 25,
    fatGrams: 3,
    fibreGrams: 3,
    isEstimate: true,
  },
  {
    id: 'biryani',
    name: 'Chicken biryani',
    basis: 'dish-estimate',
    caloriesKcal: 185,
    proteinGrams: 8,
    carbohydratesGrams: 24,
    fatGrams: 6,
    fibreGrams: 1,
    isEstimate: true,
  },
  {
    id: 'milk-whole',
    name: 'Whole milk',
    basis: 'generic-food',
    caloriesKcal: 61,
    proteinGrams: 3.2,
    carbohydratesGrams: 4.8,
    fatGrams: 3.3,
    fibreGrams: 0,
    isEstimate: true,
  },
  {
    id: 'tea-milk',
    name: 'Milk tea (sweetened)',
    basis: 'dish-estimate',
    caloriesKcal: 45,
    proteinGrams: 1.5,
    carbohydratesGrams: 7,
    fatGrams: 1.4,
    fibreGrams: 0,
    isEstimate: true,
  },
  {
    id: 'apple',
    name: 'Apple',
    basis: 'generic-food',
    caloriesKcal: 52,
    proteinGrams: 0.3,
    carbohydratesGrams: 13.8,
    fatGrams: 0.2,
    fibreGrams: 2.4,
    isEstimate: true,
  },
  {
    id: 'mango',
    name: 'Mango',
    basis: 'generic-food',
    caloriesKcal: 60,
    proteinGrams: 0.8,
    carbohydratesGrams: 15,
    fatGrams: 0.4,
    fibreGrams: 1.6,
    isEstimate: true,
  },
  {
    id: 'potato',
    name: 'Boiled potato',
    basis: 'generic-food',
    caloriesKcal: 87,
    proteinGrams: 1.9,
    carbohydratesGrams: 20.1,
    fatGrams: 0.1,
    fibreGrams: 1.8,
    isEstimate: true,
  },
  {
    id: 'chicken-breast',
    name: 'Chicken breast, cooked',
    basis: 'generic-food',
    caloriesKcal: 165,
    proteinGrams: 31,
    carbohydratesGrams: 0,
    fatGrams: 3.6,
    fibreGrams: 0,
    isEstimate: true,
  },
  {
    id: 'orange',
    name: 'Orange',
    basis: 'generic-food',
    caloriesKcal: 47,
    proteinGrams: 0.9,
    carbohydratesGrams: 11.8,
    fatGrams: 0.1,
    fibreGrams: 2.4,
    isEstimate: true,
  },
  {
    id: 'yogurt-plain',
    name: 'Plain yogurt',
    basis: 'generic-food',
    caloriesKcal: 61,
    proteinGrams: 3.5,
    carbohydratesGrams: 4.7,
    fatGrams: 3.3,
    fibreGrams: 0,
    isEstimate: true,
  },
];

export function searchFoods(query: string): NutritionRecord[] {
  const normalized = query.trim().toLocaleLowerCase();
  if (!normalized) return starterFoods;

  return starterFoods.filter((food) =>
    food.name.toLocaleLowerCase().includes(normalized),
  );
}

export function calculateNutrition(
  food: NutritionRecord,
  quantityGrams: number,
): Omit<NutritionRecord, 'id' | 'name' | 'basis' | 'isEstimate'> {
  if (!Number.isFinite(quantityGrams) || quantityGrams < 0) {
    throw new RangeError('Food quantity must be a non-negative number of grams.');
  }
  const portion = quantityGrams / 100;
  return {
    caloriesKcal: round(food.caloriesKcal * portion),
    proteinGrams: round(food.proteinGrams * portion),
    carbohydratesGrams: round(food.carbohydratesGrams * portion),
    fatGrams: round(food.fatGrams * portion),
    fibreGrams: round(food.fibreGrams * portion),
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

function round(value: number): number {
  return Math.round((value + Number.EPSILON) * 10) / 10;
}
