import { afterEach, describe, expect, it, vi } from 'vitest';

import { allFoods } from '@/nutrition/catalog';

import {
  parseUnderstoodItems,
  testTextLookupKey,
  TextLookupError,
  understandDescription,
  understandPhoto,
  type UnderstoodItem,
} from './textLookup';

const unknownItem: UnderstoodItem = {
  name: 'fried triangle snack',
  foodId: null,
  estimatedGrams: 60,
  confidence: 'medium',
  alternatives: [],
  per100g: { kcal: 200, protein: 4, carbs: 30, fat: 7, fibre: 2 },
};

function response(
  status: number,
  body: unknown = {
    candidates: [
      { content: { parts: [{ text: JSON.stringify({ items: [unknownItem] }) }] } },
    ],
  },
): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

afterEach(() => {
  vi.useRealTimers();
});

describe('text food understanding', () => {
  it('accepts a valid unknown-food estimate and sends only typed text and catalogue names', async () => {
    const fetcher = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const request = JSON.parse(String(init?.body)) as {
        contents: { parts: { text: string }[] }[];
        tools?: unknown[];
      };
      const prompt = request.contents[0].parts[0].text;
      expect(prompt).toContain('fried triangle snack');
      expect(prompt).toContain(allFoods[0].id);
      expect(prompt).not.toContain('"per100g"');
      expect(prompt).not.toContain('"aliases"');
      expect(request.tools).toBeUndefined();
      expect(init?.headers).toHaveProperty('x-goog-api-key', 'owner-key');
      return response(200);
    });

    await expect(
      understandDescription(
        'fried triangle snack with potato inside',
        allFoods,
        'owner-key',
        {
          fetcher: fetcher as typeof fetch,
        },
      ),
    ).resolves.toEqual([unknownItem]);
  });

  it('rejects invalid calorie and macro estimates', async () => {
    const invalid = {
      ...unknownItem,
      per100g: { kcal: 900, protein: 100, carbs: 100, fat: 100, fibre: 5 },
    };
    const fetcher = vi.fn(async () =>
      response(200, {
        candidates: [
          { content: { parts: [{ text: JSON.stringify({ items: [invalid] }) }] } },
        ],
      }),
    );

    await expect(
      understandDescription('some dish', allFoods, 'owner-key', {
        fetcher: fetcher as typeof fetch,
      }),
    ).rejects.toMatchObject({ kind: 'invalid' });
    expect(() =>
      parseUnderstoodItems([{ ...unknownItem, foodId: allFoods[0].id }], allFoods),
    ).toThrow('The response could not be validated.');
  });

  it('maps a timeout to a safe typed error', async () => {
    const fetcher = vi.fn(
      (_url: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );

    await expect(
      understandDescription('dudh cha', allFoods, 'owner-key', {
        fetcher: fetcher as typeof fetch,
        timeoutMs: 1,
      }),
    ).rejects.toMatchObject({ kind: 'timeout' });
  });

  it('recognises the 400 that Google returns for a wrong key', async () => {
    const fetcher = vi.fn(async () =>
      response(400, { error: { details: [{ reason: 'API_KEY_INVALID' }] } }),
    ) as typeof fetch;
    await expect(testTextLookupKey('wrong', fetcher)).rejects.toMatchObject({
      kind: 'bad-key',
    });
    await expect(
      understandPhoto('AAAA', allFoods, 'wrong', { fetcher }),
    ).rejects.toMatchObject({ kind: 'bad-key' });
  });

  it('reports why Google rejected a request and keeps server errors retryable', async () => {
    const answer = (status: number, body?: unknown) =>
      understandPhoto('AAAA', allFoods, 'owner-key', {
        fetcher: vi.fn(async () => response(status, body)) as typeof fetch,
      });
    await expect(
      answer(400, { error: { message: 'Too complex.' } }),
    ).rejects.toMatchObject({ kind: 'rejected', detail: 'Too complex.' });
    await expect(answer(404)).rejects.toMatchObject({ kind: 'rejected' });
    await expect(answer(503)).rejects.toMatchObject({ kind: 'unavailable' });
  });

  it('sends a photo as an inline JPEG and accepts a photo without food', async () => {
    const fetcher = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const request = JSON.parse(String(init?.body)) as {
        contents: { parts: unknown[] }[];
      };
      expect(request.contents[0].parts[0]).toEqual({
        inlineData: { mimeType: 'image/jpeg', data: 'AAAA' },
      });
      return response(200, {
        candidates: [{ content: { parts: [{ text: '{"items":[]}' }] } }],
      });
    });
    await expect(
      understandPhoto('AAAA', allFoods, 'owner-key', {
        fetcher: fetcher as typeof fetch,
      }),
    ).resolves.toEqual([]);
  });

  it('maps offline failures and rate limits without exposing provider details', async () => {
    await expect(
      understandDescription('dudh cha', allFoods, 'owner-key', {
        fetcher: vi.fn(async () => {
          throw new Error('network unavailable');
        }) as typeof fetch,
      }),
    ).rejects.toBeInstanceOf(TextLookupError);

    await expect(
      understandDescription('dudh cha', allFoods, 'owner-key', {
        fetcher: vi.fn(async () => response(429)) as typeof fetch,
      }),
    ).rejects.toMatchObject({ kind: 'rate-limit' });
  });
});
