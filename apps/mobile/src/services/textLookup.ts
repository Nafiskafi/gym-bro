import { z } from '@gym-bro/shared';

import type { NutritionRecord } from '@/nutrition/catalog';

export const GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const TEXT_LOOKUP_TIMEOUT_MS = 8_000;
const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
const modelEndpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}`;

const per100gSchema = z
  .object({
    kcal: z.number().min(0).max(900),
    protein: z.number().min(0).max(100),
    carbs: z.number().min(0).max(100),
    fat: z.number().min(0).max(100),
    fibre: z.number().min(0).max(100),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.protein + value.carbs + value.fat > 100) {
      context.addIssue({ code: 'custom', message: 'Macros exceed 100 g per 100 g.' });
    }
    if (value.fibre > value.carbs) {
      context.addIssue({ code: 'custom', message: 'Fibre cannot exceed carbohydrates.' });
    }
    const macroKcal = value.protein * 4 + value.carbs * 4 + value.fat * 9;
    if (Math.abs(value.kcal - macroKcal) > Math.max(40, macroKcal * 0.25)) {
      context.addIssue({
        code: 'custom',
        message: 'Calories are inconsistent with macros.',
      });
    }
  });

const candidateSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    foodId: z.string().nullable(),
  })
  .strict();

const responseSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            name: z.string().trim().min(1).max(100),
            foodId: z.string().nullable(),
            estimatedGrams: z.number().positive().max(5_000),
            confidence: z.enum(['low', 'medium', 'high']),
            alternatives: z.array(candidateSchema).max(3),
            per100g: per100gSchema.nullable(),
          })
          .strict(),
      )
      .max(20),
  })
  .strict()
  .superRefine((value, context) => {
    value.items.forEach((item, index) => {
      if (item.foodId === null && item.per100g === null) {
        context.addIssue({
          code: 'custom',
          path: ['items', index, 'per100g'],
          message: 'Unmatched food requires AI-estimated nutrients.',
        });
      } else if (item.foodId !== null && item.per100g !== null) {
        context.addIssue({
          code: 'custom',
          path: ['items', index, 'per100g'],
          message: 'Matched food must use nutrients from the local database.',
        });
      }
    });
  });

export type UnderstoodItem = z.infer<typeof responseSchema>['items'][number];

export interface FoodUnderstandingProvider {
  understand(
    description: string,
    foods: Pick<NutritionRecord, 'id' | 'name'>[],
    apiKey: string,
    options?: { signal?: AbortSignal },
  ): Promise<UnderstoodItem[]>;
}

export function validatePer100g(value: unknown): NonNullable<UnderstoodItem['per100g']> {
  const parsed = per100gSchema.safeParse(value);
  if (!parsed.success) throw new TextLookupError('invalid');
  return parsed.data;
}

export function parseUnderstoodItems(
  items: unknown,
  foods: Pick<NutritionRecord, 'id' | 'name'>[],
): UnderstoodItem[] {
  const parsed = responseSchema.safeParse({ items });
  if (!parsed.success) throw new TextLookupError('invalid');
  const validFoodIds = new Set(foods.map((food) => food.id));
  if (
    parsed.data.items.some(
      (item) =>
        (item.foodId !== null && !validFoodIds.has(item.foodId)) ||
        item.alternatives.some(
          (alternative) =>
            alternative.foodId !== null && !validFoodIds.has(alternative.foodId),
        ),
    )
  ) {
    throw new TextLookupError('invalid');
  }
  return parsed.data.items;
}

export class TextLookupError extends Error {
  constructor(
    readonly kind:
      'offline' | 'timeout' | 'bad-key' | 'rate-limit' | 'unavailable' | 'invalid',
  ) {
    super(
      kind === 'timeout'
        ? 'Food understanding timed out.'
        : kind === 'bad-key'
          ? 'The saved Google AI key was rejected.'
          : kind === 'rate-limit'
            ? 'Food understanding is temporarily rate limited.'
            : kind === 'invalid'
              ? 'The response could not be validated.'
              : 'Food understanding is unavailable.',
    );
    this.name = 'TextLookupError';
  }
}

export async function understandDescription(
  description: string,
  foods: Pick<NutritionRecord, 'id' | 'name'>[],
  apiKey: string,
  options: { signal?: AbortSignal; fetcher?: typeof fetch; timeoutMs?: number } = {},
): Promise<UnderstoodItem[]> {
  const input = description.trim();
  if (!input || input.length > 300)
    throw new RangeError('Description must be 1–300 characters.');
  const fetcher = options.fetcher ?? globalThis.fetch;
  const timeoutController = new AbortController();
  const timeout = setTimeout(
    () => timeoutController.abort(),
    options.timeoutMs ?? TEXT_LOOKUP_TIMEOUT_MS,
  );
  const abort = () => timeoutController.abort();
  options.signal?.addEventListener('abort', abort, { once: true });

  try {
    const response = await fetcher(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      signal: timeoutController.signal,
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: [
                  'Understand the entire typed food description. Split it into the foods the user means,',
                  'including likely portions and mixed English, Banglish, Bangla, typos, and dish descriptions.',
                  'Choose a foodId only when a listed local food is a good match; otherwise use null.',
                  'Do not invent certainty. For foodId null, provide plausible per-100 g nutrients as estimates.',
                  'Return estimatedGrams, confidence, and up to three alternatives for each item.',
                  'Return JSON only.',
                  `Description: ${input}`,
                  `Local foods (id and name): ${JSON.stringify(
                    foods.map(({ id, name }) => ({ id, name })),
                  )}`,
                ].join('\n'),
              },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              items: {
                type: 'ARRAY',
                maxItems: 20,
                items: {
                  type: 'OBJECT',
                  properties: {
                    name: { type: 'STRING' },
                    foodId: { type: 'STRING', nullable: true },
                    estimatedGrams: { type: 'NUMBER' },
                    confidence: {
                      type: 'STRING',
                      enum: ['low', 'medium', 'high'],
                    },
                    alternatives: {
                      type: 'ARRAY',
                      maxItems: 3,
                      items: {
                        type: 'OBJECT',
                        properties: {
                          name: { type: 'STRING' },
                          foodId: { type: 'STRING', nullable: true },
                        },
                        required: ['name', 'foodId'],
                      },
                    },
                    per100g: {
                      type: 'OBJECT',
                      nullable: true,
                      properties: {
                        kcal: { type: 'NUMBER' },
                        protein: { type: 'NUMBER' },
                        carbs: { type: 'NUMBER' },
                        fat: { type: 'NUMBER' },
                        fibre: { type: 'NUMBER' },
                      },
                      required: ['kcal', 'protein', 'carbs', 'fat', 'fibre'],
                    },
                  },
                  required: [
                    'name',
                    'foodId',
                    'estimatedGrams',
                    'confidence',
                    'alternatives',
                    'per100g',
                  ],
                },
              },
            },
            required: ['items'],
          },
        },
      }),
    });
    if (response.status === 401 || response.status === 403) {
      throw new TextLookupError('bad-key');
    }
    if (response.status === 429) throw new TextLookupError('rate-limit');
    if (!response.ok) throw new TextLookupError('unavailable');

    const envelope: unknown = await response.json();
    const content = z
      .object({
        candidates: z
          .array(
            z.object({
              content: z.object({
                parts: z.array(z.object({ text: z.string().optional() })),
              }),
            }),
          )
          .min(1),
      })
      .safeParse(envelope).data?.candidates[0]?.content.parts[0]?.text;
    if (typeof content !== 'string') throw new TextLookupError('invalid');
    let decoded: unknown;
    try {
      decoded = JSON.parse(content);
    } catch {
      throw new TextLookupError('invalid');
    }
    const objectResult = z.object({ items: z.unknown() }).safeParse(decoded);
    if (!objectResult.success) throw new TextLookupError('invalid');
    return parseUnderstoodItems(objectResult.data.items, foods);
  } catch (error) {
    if (error instanceof TextLookupError || error instanceof RangeError) throw error;
    if (timeoutController.signal.aborted) {
      throw new TextLookupError(options.signal?.aborted ? 'offline' : 'timeout');
    }
    throw new TextLookupError('offline');
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener('abort', abort);
  }
}

export async function testTextLookupKey(
  apiKey: string,
  fetcher: typeof fetch = globalThis.fetch,
): Promise<void> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TEXT_LOOKUP_TIMEOUT_MS);
  try {
    const response = await fetcher(modelEndpoint, {
      method: 'GET',
      headers: { 'x-goog-api-key': apiKey },
      signal: controller.signal,
    });
    if (response.status === 401 || response.status === 403) {
      throw new TextLookupError('bad-key');
    }
    if (response.status === 429) throw new TextLookupError('rate-limit');
    if (!response.ok) throw new TextLookupError('unavailable');
  } catch (error) {
    if (error instanceof TextLookupError) throw error;
    if (controller.signal.aborted) throw new TextLookupError('timeout');
    throw new TextLookupError('offline');
  } finally {
    clearTimeout(timeout);
  }
}

export const geminiTextUnderstandingProvider: FoodUnderstandingProvider = {
  understand: understandDescription,
};
