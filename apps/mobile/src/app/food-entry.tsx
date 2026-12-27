import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Check, ChevronLeft } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { Screen } from '@/components/Screen';
import {
  addCustomFood,
  addFoodEntries,
  listCustomFoods,
  updateFoodEntry,
  type CustomFood,
  type FoodEntry,
  type MealCategory,
  type NewFoodEntry,
} from '@/database/foodEntries';
import {
  cacheUnderstoodDescription,
  confirmPendingFoodLookup,
  getCachedFoodDescription,
  getOnlineLookupSettings,
  getPendingFoodLookup,
  deletePendingFoodLookup,
  savePendingFoodLookup,
} from '@/database/textLookup';
import {
  allFoods,
  calculateNutrition,
  findFoodById,
  type NutritionRecord,
} from '@/nutrition/catalog';
import { parseCasualFoodText, type ParsedFoodItem } from '@/nutrition/parse';
import { useAppTheme } from '@/providers/ThemePreferenceProvider';
import { readGoogleAiKey } from '@/services/lookupKey';
import {
  TextLookupError,
  geminiTextUnderstandingProvider,
  parseUnderstoodItems,
  validatePer100g,
  type UnderstoodItem,
} from '@/services/textLookup';

const meals: { value: MealCategory; label: string }[] = [
  { value: 'breakfast', label: 'Breakfast' },
  { value: 'lunch', label: 'Lunch' },
  { value: 'dinner', label: 'Dinner' },
  { value: 'snacks', label: 'Snacks' },
  { value: 'other', label: 'Other' },
];

type EditableItem = ParsedFoodItem & {
  food: NutritionRecord | null;
  customName?: string;
  customKcal?: number;
  customProtein?: number;
  customCarbs?: number;
  customFat?: number;
  customFibre?: number;
};

export default function FoodEntryScreen(): React.JSX.Element {
  const { entryId, pendingId: routePendingId } = useLocalSearchParams<{
    entryId?: string;
    pendingId?: string;
  }>();
  const db = useSQLiteContext();
  const router = useRouter();
  const { colors } = useAppTheme();
  const [text, setText] = useState('');
  const [meal, setMeal] = useState<MealCategory>('other');
  const [customFoods, setCustomFoods] = useState<CustomFood[]>([]);
  const [itemOverrides, setItemOverrides] = useState<
    Record<number, Partial<EditableItem>>
  >({});
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lookupKey, setLookupKey] = useState<string | null>(null);
  const [lookupEnabled, setLookupEnabled] = useState(false);
  const [lookupReady, setLookupReady] = useState(false);
  const [understoodItems, setUnderstoodItems] = useState<UnderstoodItem[] | null>(null);
  const [understoodOverrides, setUnderstoodOverrides] = useState<
    Record<number, Partial<UnderstoodItem>>
  >({});
  const [understanding, setUnderstanding] = useState(false);
  const [lookupMessage, setLookupMessage] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(routePendingId ?? null);
  const [pendingStatus, setPendingStatus] = useState<'pending' | 'ready' | null>(null);
  const saveGuard = useRef(false);
  const pendingIdRef = useRef<string | null>(routePendingId ?? null);
  const understandingPromiseRef = useRef<Promise<UnderstoodItem[]> | null>(null);
  const understandingControllerRef = useRef<AbortController | null>(null);
  const isEditing = Boolean(entryId);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void Promise.all([getOnlineLookupSettings(db), readGoogleAiKey()])
        .then(([settings, key]) => {
          if (!active) return;
          setLookupEnabled(settings.enabled && settings.consented);
          setLookupKey(key);
          setLookupReady(true);
        })
        .catch((error: unknown) => {
          if (active) {
            setLoadError(
              error instanceof Error
                ? error.message
                : 'Could not load online lookup settings.',
            );
          }
        });
      void listCustomFoods(db)
        .then((foods) => {
          if (active) setCustomFoods(foods);
        })
        .catch((error: unknown) => {
          if (active)
            setLoadError(
              error instanceof Error ? error.message : 'Could not load saved foods.',
            );
        });
      if (entryId) {
        void db
          .getFirstAsync<
            FoodEntry & { food_id: string | null; per100g_json: string | null }
          >(
            `SELECT id, food_name, consumed_at, local_date, meal_category,
                    quantity_grams, calories_kcal, protein_grams,
                    carbohydrates_grams, fat_grams, fibre_grams,
                    nutrition_method, source_id, note, food_id, per100g_json
               FROM food_entries WHERE id = ?`,
            entryId,
          )
          .then((entry) => {
            if (!active) return;
            if (!entry) return;
            setText(entry.food_name);
            setMeal(entry.meal_category);
            setItemOverrides({
              0: {
                grams: entry.quantity_grams,
              },
            });
          });
      }
      if (routePendingId) {
        pendingIdRef.current = routePendingId;
        void getPendingFoodLookup(db, routePendingId)
          .then((lookup) => {
            if (!active || !lookup) return;
            setText(lookup.description);
            setMeal(lookup.meal_category);
            setPendingStatus(lookup.status);
            if (lookup.result_json) {
              const results = JSON.parse(lookup.result_json) as unknown;
              setUnderstoodItems(parseUnderstoodItems(results, allFoods));
            }
          })
          .catch((error: unknown) => {
            if (active)
              setLoadError(
                error instanceof Error ? error.message : 'Could not load pending food.',
              );
          });
      }
      return () => {
        active = false;
        if (!pendingIdRef.current) understandingControllerRef.current?.abort();
      };
    }, [db, entryId, routePendingId]),
  );

  const startUnderstanding = useCallback(
    (description: string): Promise<UnderstoodItem[]> => {
      if (understandingPromiseRef.current) return understandingPromiseRef.current;
      const controller = new AbortController();
      understandingControllerRef.current = controller;
      const request = (async () => {
        const cached = await getCachedFoodDescription(db, description);
        return (
          cached ??
          (await geminiTextUnderstandingProvider.understand(
            description,
            allFoods,
            lookupKey ?? '',
            {
              signal: controller.signal,
            },
          ))
        );
      })().then(async (results) => {
        setUnderstoodItems(results);
        setUnderstoodOverrides({});
        const pending = pendingIdRef.current;
        await cacheUnderstoodDescription(db, description, results, pending ?? undefined);
        if (pending) setPendingStatus('ready');
        return results;
      });
      const tracked = request.catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setLookupMessage(
            error instanceof TextLookupError
              ? error.message
              : error instanceof Error
                ? error.message
                : 'Food understanding is unavailable.',
          );
        }
        if (understandingPromiseRef.current === tracked) {
          understandingPromiseRef.current = null;
        }
        throw error;
      });
      understandingPromiseRef.current = tracked;
      return tracked;
    },
    [db, lookupKey],
  );

  useEffect(() => {
    if (!pendingIdRef.current) {
      understandingControllerRef.current?.abort();
      understandingControllerRef.current = null;
      understandingPromiseRef.current = null;
    }
    if (!lookupReady || isEditing || !text.trim()) return;
    if (pendingStatus === 'ready') return;
    const parsed = parseCasualFoodText(text);
    const allExact = parsed.length > 0 && parsed.every((item) => item.foodId !== null);
    if (allExact || text.trim().length > 300) return;
    if (!lookupEnabled || !lookupKey) {
      return;
    }
    const timer = setTimeout(() => {
      setUnderstanding(true);
      setLookupMessage(null);
      void startUnderstanding(text)
        .catch(() => undefined)
        .finally(() => {
          if (!understandingControllerRef.current?.signal.aborted)
            setUnderstanding(false);
        });
    }, 500);
    return () => {
      clearTimeout(timer);
      if (!pendingIdRef.current) understandingControllerRef.current?.abort();
    };
  }, [
    isEditing,
    lookupEnabled,
    lookupKey,
    lookupReady,
    pendingStatus,
    startUnderstanding,
    text,
  ]);

  const items = useMemo<EditableItem[]>(() => {
    if (!text.trim()) return [];
    return parseCasualFoodText(text).map((item, index) => {
      let food = item.foodId ? (findFoodById(item.foodId) ?? null) : null;
      if (!food && item.confidence === 'low') {
        const custom = customFoods.find(
          (entry) => entry.name.toLocaleLowerCase() === normalize(item.rawText),
        );
        if (custom) {
          food = {
            id: custom.id,
            name: custom.name,
            basis: 'generic-food',
            caloriesKcal: custom.per100g.kcal,
            proteinGrams: custom.per100g.protein,
            carbohydratesGrams: custom.per100g.carbs,
            fatGrams: custom.per100g.fat,
            fibreGrams: custom.per100g.fibre,
            isEstimate: true,
            aliases: [custom.name],
            units: { g: 1 },
            defaultUnit: 'g',
            source: custom.source,
            per100gSourceId: custom.source,
          };
        }
      }
      return { ...item, food, ...(itemOverrides[index] ?? {}) };
    });
  }, [customFoods, itemOverrides, text]);

  const updateItem = (index: number, patch: Partial<EditableItem>) => {
    setItemOverrides((current) => ({
      ...current,
      [index]: { ...(current[index] ?? {}), ...patch },
    }));
  };

  const resolvedAiItems =
    understoodItems?.map((item, index) => ({
      ...item,
      ...(understoodOverrides[index] ?? {}),
    })) ?? null;
  const noUnderstandingResults = understoodItems !== null && understoodItems.length === 0;
  const pendingHasNoResult = Boolean(
    pendingId && pendingStatus === 'ready' && !resolvedAiItems?.length,
  );

  const updateUnderstoodItem = (index: number, patch: Partial<UnderstoodItem>) => {
    setUnderstoodOverrides((current) => ({
      ...current,
      [index]: { ...(current[index] ?? {}), ...patch },
    }));
  };

  const submit = async () => {
    if (items.length === 0 || saving || saveGuard.current) return;
    saveGuard.current = true;
    setSaving(true);
    try {
      if (resolvedAiItems && resolvedAiItems.length > 0) {
        const inputs: NewFoodEntry[] = [];
        for (const item of resolvedAiItems) {
          const localFood = item.foodId ? findFoodById(item.foodId) : undefined;
          if (localFood) {
            inputs.push({
              food: localFood,
              quantityGrams: item.estimatedGrams,
              mealCategory: meal,
            });
            continue;
          }
          if (!item.per100g) {
            throw new Error(`Add nutrition values for "${item.name}" before saving.`);
          }
          const per100g = validatePer100g(item.per100g);
          const custom = await addCustomFood(db, {
            name: item.name,
            per100g,
            source: 'AI estimate',
          });
          const estimatedFood: NutritionRecord = {
            id: custom.id,
            name: custom.name,
            basis: 'generic-food',
            caloriesKcal: custom.per100g.kcal,
            proteinGrams: custom.per100g.protein,
            carbohydratesGrams: custom.per100g.carbs,
            fatGrams: custom.per100g.fat,
            fibreGrams: custom.per100g.fibre,
            isEstimate: true,
            aliases: [custom.name],
            units: { g: 1 },
            defaultUnit: 'g',
            source: 'AI estimate',
            per100gSourceId: 'AI estimate',
          };
          inputs.push({
            food: estimatedFood,
            quantityGrams: item.estimatedGrams,
            mealCategory: meal,
          });
        }
        if (pendingId) await confirmPendingFoodLookup(db, pendingId, inputs, meal);
        else await addFoodEntries(db, inputs);
        router.back();
        return;
      }

      const needsUnderstanding = items.some((item) => item.food === null);
      const manualNutritionEntered = items.every(
        (item) => item.food !== null || Number.isFinite(item.customKcal),
      );
      if (
        needsUnderstanding &&
        lookupEnabled &&
        lookupKey &&
        !manualNutritionEntered &&
        !entryId
      ) {
        const queuedId = pendingId ?? (await savePendingFoodLookup(db, text, meal));
        pendingIdRef.current = queuedId;
        setPendingId(queuedId);
        setPendingStatus('pending');
        setUnderstanding(true);
        void startUnderstanding(text)
          .then(() => setPendingStatus('ready'))
          .catch((error: unknown) => {
            setLookupMessage(
              error instanceof TextLookupError
                ? error.message
                : error instanceof Error
                  ? error.message
                  : 'Food understanding is unavailable.',
            );
          })
          .finally(() => setUnderstanding(false));
        router.back();
        return;
      }

      if (entryId && items.length === 1) {
        const item = items[0];
        if (!item.food)
          throw new Error('Set a known food or custom nutrition values before saving.');
        await updateFoodEntry(db, entryId, {
          food: item.food,
          quantityGrams: item.grams,
          mealCategory: meal,
        });
      } else {
        const inputs: NewFoodEntry[] = [];
        for (const item of items) {
          if (!item.food) {
            const name = (item.customName ?? item.rawText).trim();
            const kcal = Number(item.customKcal);
            if (!name || !Number.isFinite(kcal) || kcal < 0) {
              throw new Error(`Enter a name and nutrition for "${item.rawText}".`);
            }
            const custom = await addCustomFood(db, {
              name,
              per100g: {
                kcal,
                protein: Number(item.customProtein) || 0,
                carbs: Number(item.customCarbs) || 0,
                fat: Number(item.customFat) || 0,
                fibre: Number(item.customFibre) || 0,
              },
            });
            const resolvedFood: NutritionRecord = {
              id: custom.id,
              name: custom.name,
              basis: 'generic-food',
              caloriesKcal: custom.per100g.kcal,
              proteinGrams: custom.per100g.protein,
              carbohydratesGrams: custom.per100g.carbs,
              fatGrams: custom.per100g.fat,
              fibreGrams: custom.per100g.fibre,
              isEstimate: true,
              aliases: [custom.name],
              units: { g: 1 },
              defaultUnit: 'g',
              source: custom.source,
              per100gSourceId: custom.source,
            };
            inputs.push({
              food: resolvedFood,
              quantityGrams: item.grams,
              mealCategory: meal,
            });
            continue;
          }
          inputs.push({ food: item.food, quantityGrams: item.grams, mealCategory: meal });
        }
        await addFoodEntries(db, inputs);
      }
      router.back();
    } catch (error) {
      Alert.alert(
        'Could not save food',
        error instanceof Error ? error.message : 'Please try again.',
      );
    } finally {
      saveGuard.current = false;
      setSaving(false);
    }
  };

  const discardPending = async () => {
    if (!pendingId) return;
    understandingControllerRef.current?.abort();
    understandingControllerRef.current = null;
    understandingPromiseRef.current = null;
    try {
      await deletePendingFoodLookup(db, pendingId);
      router.back();
    } catch (error) {
      Alert.alert(
        'Could not discard pending food',
        error instanceof Error ? error.message : 'Please try again.',
      );
    }
  };

  return (
    <Screen>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.keyboard}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => router.back()}
          style={styles.back}
        >
          <ChevronLeft color={colors.accent} size={20} />
          <Text style={[styles.backText, { color: colors.accent }]}>Today</Text>
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>
          {isEditing ? 'Edit food' : 'Add food'}
        </Text>
        <Text style={[styles.subtitle, { color: colors.muted }]}>
          Type what you ate. Exact catalogue matches work offline.
        </Text>
        {loadError ? (
          <Text
            accessibilityRole="alert"
            style={[styles.error, { color: colors.accent }]}
          >
            {loadError}
          </Text>
        ) : null}

        <TextInput
          accessibilityLabel="Casual food description"
          autoCapitalize="none"
          multiline
          placeholder="e.g. 2 shingara and dudh cha"
          placeholderTextColor={colors.muted}
          editable={!pendingId}
          onChangeText={(value) => {
            setText(value);
            setUnderstanding(false);
            setLookupMessage(
              value.trim().length > 300
                ? 'Online understanding supports descriptions up to 300 characters.'
                : null,
            );
            setUnderstoodItems(null);
            setUnderstoodOverrides({});
          }}
          style={[
            styles.largeInput,
            {
              color: colors.text,
              backgroundColor: colors.surface,
              borderColor: colors.border,
            },
          ]}
          value={text}
        />

        {understanding ? (
          <Text
            accessibilityRole="status"
            style={[styles.lookupStatus, { color: colors.accent }]}
          >
            Understanding…
          </Text>
        ) : null}
        {lookupMessage ? (
          <Text
            accessibilityRole="alert"
            style={[styles.lookupStatus, { color: colors.muted }]}
          >
            {lookupMessage}
          </Text>
        ) : null}
        {pendingId && pendingStatus === 'pending' ? (
          <Text style={[styles.lookupStatus, { color: colors.muted }]}>
            This description is saved as pending. Nothing is counted until you review and
            confirm the result.
          </Text>
        ) : null}
        {noUnderstandingResults ? (
          <Text style={[styles.lookupStatus, { color: colors.muted }]}>
            No food guesses were returned. Enter the food and nutrition manually
            {pendingId ? ' after discarding this pending lookup' : ''}.
          </Text>
        ) : null}
        {pendingId ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => void discardPending()}
            style={styles.discardPending}
          >
            <Text style={[styles.discardPendingText, { color: colors.accent }]}>
              Discard pending description
            </Text>
          </Pressable>
        ) : null}

        {resolvedAiItems
          ? resolvedAiItems.map((item, index) => {
              const localFood = item.foodId ? findFoodById(item.foodId) : undefined;
              const grams = item.estimatedGrams;
              const estimated =
                localFood && grams > 0
                  ? calculateNutrition(localFood, grams)
                  : item.per100g && grams > 0
                    ? {
                        caloriesKcal: Math.round(item.per100g.kcal * grams) / 100,
                        proteinGrams:
                          Math.round(item.per100g.protein * grams * 10) / 1000,
                        carbohydratesGrams:
                          Math.round(item.per100g.carbs * grams * 10) / 1000,
                        fatGrams: Math.round(item.per100g.fat * grams * 10) / 1000,
                        fibreGrams: Math.round(item.per100g.fibre * grams * 10) / 1000,
                      }
                    : null;
              return (
                <View
                  key={`${item.name}-${index}`}
                  style={[
                    styles.itemCard,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.itemName, { color: colors.text }]}>
                    {localFood?.name ?? item.name}
                  </Text>
                  <Text style={[styles.suggestion, { color: colors.accent }]}>
                    {localFood
                      ? 'Local database match'
                      : 'AI estimate · review before saving'}
                    {' · '}Confidence: {item.confidence}
                  </Text>
                  <TextInput
                    accessibilityLabel="Change understood food"
                    onChangeText={(value) => {
                      const normalized = normalize(value);
                      const replacement = allFoods.find((food) =>
                        [food.name, ...food.aliases].some(
                          (alias) => normalize(alias) === normalized,
                        ),
                      );
                      updateUnderstoodItem(index, {
                        name: value,
                        foodId: replacement?.id ?? null,
                        per100g: replacement ? null : item.per100g,
                      });
                    }}
                    placeholder="Change food"
                    placeholderTextColor={colors.muted}
                    style={[
                      styles.field,
                      { color: colors.text, borderColor: colors.border },
                    ]}
                    value={item.name}
                  />
                  {item.alternatives.length > 0 ? (
                    <View style={styles.alternativeList}>
                      {item.alternatives.map((alternative) => (
                        <Pressable
                          key={`${alternative.name}-${alternative.foodId ?? 'ai'}`}
                          accessibilityRole="button"
                          onPress={() =>
                            updateUnderstoodItem(index, {
                              name: alternative.name,
                              foodId: alternative.foodId,
                              per100g: alternative.foodId ? null : null,
                            })
                          }
                          style={[
                            styles.alternative,
                            {
                              borderColor: colors.border,
                              backgroundColor: colors.surface,
                            },
                          ]}
                        >
                          <Text
                            style={[styles.alternativeText, { color: colors.accent }]}
                          >
                            Use {alternative.name}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  ) : null}
                  <View style={styles.quantityRow}>
                    <Text style={[styles.quantityLabel, { color: colors.muted }]}>
                      Grams
                    </Text>
                    <TextInput
                      accessibilityLabel={`${item.name} grams`}
                      keyboardType="decimal-pad"
                      onChangeText={(value) =>
                        updateUnderstoodItem(index, {
                          estimatedGrams: Number(value) || 0,
                        })
                      }
                      style={[
                        styles.gramsInput,
                        { color: colors.text, borderColor: colors.border },
                      ]}
                      value={String(item.estimatedGrams)}
                    />
                  </View>
                  {!localFood && !item.per100g ? (
                    <View style={styles.manualNutritionFields}>
                      {(
                        [
                          ['kcal', 'kcal'],
                          ['protein g', 'protein'],
                          ['carbs g', 'carbs'],
                          ['fat g', 'fat'],
                          ['fibre g', 'fibre'],
                        ] as const
                      ).map(([label, key]) => (
                        <TextInput
                          key={key}
                          accessibilityLabel={`${label} per 100 g`}
                          keyboardType="decimal-pad"
                          onChangeText={(value) =>
                            updateUnderstoodItem(index, {
                              per100g: {
                                ...(item.per100g ?? {
                                  kcal: 0,
                                  protein: 0,
                                  carbs: 0,
                                  fat: 0,
                                  fibre: 0,
                                }),
                                [key]: Number(value) || 0,
                              },
                            })
                          }
                          placeholder={`${label} per 100 g`}
                          placeholderTextColor={colors.muted}
                          style={[
                            styles.field,
                            { color: colors.text, borderColor: colors.border },
                          ]}
                        />
                      ))}
                    </View>
                  ) : null}
                  {estimated ? (
                    <Text style={[styles.nutrition, { color: colors.muted }]}>
                      {estimated.caloriesKcal} kcal · {estimated.proteinGrams} g protein ·{' '}
                      {estimated.carbohydratesGrams} g carbs · {estimated.fatGrams} g fat
                      {' · '}
                      {estimated.fibreGrams === null
                        ? 'fibre unavailable'
                        : `${estimated.fibreGrams} g fibre`}
                      {' · '}
                      {localFood ? 'local estimate' : 'AI estimate'}
                    </Text>
                  ) : null}
                </View>
              );
            })
          : items.map((item, index) => {
              const nutrition = item.food
                ? calculateNutrition(item.food, item.grams)
                : null;
              return (
                <View
                  key={`${item.rawText}-${index}`}
                  style={[
                    styles.itemCard,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  {item.food ? (
                    <>
                      <Text style={[styles.itemName, { color: colors.text }]}>
                        {item.food.name}
                      </Text>
                      {item.confidence === 'low' ? (
                        <Text style={[styles.suggestion, { color: colors.accent }]}>
                          Did you mean a similar food?
                        </Text>
                      ) : null}
                      <TextInput
                        accessibilityLabel="Change food"
                        onChangeText={(value) => {
                          const normalized = normalize(value);
                          const replacement = allFoods.find((food) =>
                            [food.name, ...food.aliases].some(
                              (alias) => normalize(alias) === normalized,
                            ),
                          );
                          if (replacement) updateItem(index, { food: replacement });
                        }}
                        placeholder="Change food"
                        placeholderTextColor={colors.muted}
                        style={[
                          styles.field,
                          { color: colors.text, borderColor: colors.border },
                        ]}
                      />
                    </>
                  ) : (
                    <>
                      <Text style={[styles.itemName, { color: colors.text }]}>
                        Not recognised yet
                      </Text>
                      {item.suggestionFoodId ? (
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => {
                            const suggestion = findFoodById(item.suggestionFoodId ?? '');
                            if (suggestion) updateItem(index, { food: suggestion });
                          }}
                          style={styles.suggestionButton}
                        >
                          <Text style={[styles.suggestion, { color: colors.accent }]}>
                            Did you mean {findFoodById(item.suggestionFoodId)?.name}?
                          </Text>
                        </Pressable>
                      ) : null}
                      <TextInput
                        accessibilityLabel="Custom food name"
                        placeholder="Food name"
                        placeholderTextColor={colors.muted}
                        onChangeText={(value) => {
                          updateItem(index, { customName: value });
                        }}
                        style={[
                          styles.field,
                          { color: colors.text, borderColor: colors.border },
                        ]}
                        value={item.customName ?? item.rawText}
                      />
                      {[
                        ['kcal', 'customKcal'],
                        ['protein g', 'customProtein'],
                        ['carbs g', 'customCarbs'],
                        ['fat g', 'customFat'],
                        ['fibre g', 'customFibre'],
                      ].map(([label, key]) => (
                        <TextInput
                          key={key}
                          keyboardType="decimal-pad"
                          placeholder={`${label} per 100 g`}
                          placeholderTextColor={colors.muted}
                          onChangeText={(value) =>
                            updateItem(index, {
                              [key]: Number(value),
                            } as Partial<EditableItem>)
                          }
                          style={[
                            styles.field,
                            { color: colors.text, borderColor: colors.border },
                          ]}
                        />
                      ))}
                    </>
                  )}
                  <View style={styles.quantityRow}>
                    <Text style={[styles.quantityLabel, { color: colors.muted }]}>
                      Grams
                    </Text>
                    <TextInput
                      accessibilityLabel={`${item.food?.name ?? item.rawText} grams`}
                      keyboardType="decimal-pad"
                      onChangeText={(value) =>
                        updateItem(index, { grams: Number(value) || 0 })
                      }
                      style={[
                        styles.gramsInput,
                        { color: colors.text, borderColor: colors.border },
                      ]}
                      value={String(item.grams)}
                    />
                  </View>
                  {nutrition ? (
                    <Text style={[styles.nutrition, { color: colors.muted }]}>
                      {nutrition.caloriesKcal} kcal · {nutrition.proteinGrams} g protein ·{' '}
                      {nutrition.carbohydratesGrams} g carbs · {nutrition.fatGrams} g fat
                      · estimate
                    </Text>
                  ) : null}
                </View>
              );
            })}

        <Text style={[styles.fieldLabel, { color: colors.text }]}>Meal</Text>
        <View style={styles.mealOptions}>
          {meals.map((option) => {
            const active = meal === option.value;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                onPress={() => setMeal(option.value)}
                style={[
                  styles.mealOption,
                  {
                    backgroundColor: active ? colors.accentSoft : colors.surface,
                    borderColor: active ? colors.accent : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.mealOptionText,
                    { color: active ? colors.accent : colors.muted },
                  ]}
                >
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={[styles.disclaimer, { color: colors.muted }]}>
          All nutrition is estimated. Edit grams if the portion differs.
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{
            disabled:
              items.length === 0 ||
              saving ||
              Boolean(pendingId && pendingStatus !== 'ready') ||
              pendingHasNoResult,
          }}
          disabled={
            items.length === 0 ||
            saving ||
            Boolean(pendingId && pendingStatus !== 'ready') ||
            pendingHasNoResult
          }
          onPress={() => void submit()}
          style={[
            styles.saveButton,
            {
              backgroundColor:
                items.length === 0 ||
                saving ||
                Boolean(pendingId && pendingStatus !== 'ready') ||
                pendingHasNoResult
                  ? colors.muted
                  : colors.accent,
            },
          ]}
        >
          <Check color={colors.white} size={18} />
          <Text style={styles.saveButtonText}>
            {saving
              ? 'Saving…'
              : pendingId
                ? 'Confirm and add'
                : isEditing
                  ? 'Save changes'
                  : 'Save all'}
          </Text>
        </Pressable>
      </ScrollView>
    </Screen>
  );
}

function normalize(value: string): string {
  return value.normalize('NFKC').toLocaleLowerCase().replace(/\s+/g, ' ').trim();
}

const styles = StyleSheet.create({
  keyboard: { flexGrow: 1, paddingBottom: 30 },
  back: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 2 },
  backText: { fontSize: 13, fontWeight: '600' },
  title: { fontSize: 28, lineHeight: 35, fontWeight: '700', marginTop: 9 },
  subtitle: { fontSize: 13, lineHeight: 19, marginTop: 3, marginBottom: 20 },
  error: { fontSize: 13, marginBottom: 10 },
  lookupStatus: {
    fontSize: 12,
    lineHeight: 18,
    marginTop: 8,
    marginBottom: 3,
  },
  discardPending: { alignSelf: 'flex-start', marginTop: 10, paddingVertical: 8 },
  discardPendingText: { fontSize: 13, fontWeight: '700' },
  largeInput: {
    minHeight: 110,
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    fontSize: 16,
    textAlignVertical: 'top',
  },
  itemCard: { borderWidth: 1, borderRadius: 16, padding: 14, marginTop: 10 },
  itemName: { fontSize: 14, fontWeight: '700' },
  suggestion: { fontSize: 11, marginTop: 4 },
  suggestionButton: { alignSelf: 'flex-start', paddingVertical: 5 },
  alternativeList: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  alternative: {
    minHeight: 32,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 10,
    justifyContent: 'center',
  },
  alternativeText: { fontSize: 10, fontWeight: '700' },
  manualNutritionFields: { marginTop: 4 },
  field: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    marginTop: 7,
    fontSize: 13,
  },
  quantityRow: { flexDirection: 'row', alignItems: 'center', marginTop: 10 },
  quantityLabel: { flex: 1, fontSize: 12 },
  gramsInput: {
    width: 100,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    fontSize: 14,
  },
  nutrition: { fontSize: 11, lineHeight: 17, marginTop: 9 },
  fieldLabel: { fontSize: 13, fontWeight: '700', marginTop: 18, marginBottom: 8 },
  mealOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  mealOption: {
    minHeight: 36,
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  mealOptionText: { fontSize: 11, fontWeight: '600' },
  disclaimer: { fontSize: 10, lineHeight: 15, marginTop: 12 },
  saveButton: {
    minHeight: 52,
    borderRadius: 15,
    marginTop: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  saveButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
});
