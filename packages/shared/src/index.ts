import { z } from 'zod';

export { z };

export const MealCategorySchema = z.enum([
  'breakfast',
  'lunch',
  'dinner',
  'snacks',
  'other',
]);

export const NutritionTotalsSchema = z.object({
  caloriesKcal: z.number().nonnegative(),
  proteinGrams: z.number().nonnegative(),
  carbohydratesGrams: z.number().nonnegative(),
  fatGrams: z.number().nonnegative(),
  fibreGrams: z.number().nonnegative(),
});

export type MealCategory = z.infer<typeof MealCategorySchema>;
export type NutritionTotals = z.infer<typeof NutritionTotalsSchema>;
