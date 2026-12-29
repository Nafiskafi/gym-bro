import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Check, ChevronLeft, X } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { DecimalInput } from '@/components/DecimalInput';
import { Screen } from '@/components/Screen';
import {
  addCustomFood,
  addFoodEntries,
  customFoodRecord,
  entryFoodRecord,
  getFoodEntry,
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
  type PendingFoodLookup,
} from '@/database/textLookup';
import {
  allFoods,
  calculateNutrition,
  findFoodById,
  findFoodByName,
  normalize,
  searchFoods,
  type NutritionRecord,
} from '@/nutrition/catalog';
import { parseCasualFoodText, type ParsedFoodItem } from '@/nutrition/parse';
import { useAppTheme } from '@/providers/ThemePreferenceProvider';
import { readGoogleAiKey } from '@/services/lookupKey';
import { deletePhoto, photoUri } from '@/services/foodPhotos';
import { onLookupsChanged, retryLookup, runLookupQueue } from '@/services/lookupQueue';
import {
  needsUserRetry,
  pendingLookupStatus,
  rejectionDetail,
} from '@/services/pendingLookups';
import {
  parseUnderstoodItems,
  understandDescription,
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
  key: string;
  food: NutritionRecord | null;
  customName?: string;
  customKcal?: number;
  customProtein?: number;
  customCarbs?: number;
  customFat?: number;
  customFibre?: number;
};

type UnderstoodOverride = Partial<UnderstoodItem> & { manual?: boolean };

export default function FoodEntryScreen(): React.JSX.Element {
  const { entryId, pendingId } = useLocalSearchParams<{
    entryId?: string;
    pendingId?: string;
  }>();
  const db = useSQLiteContext();
  const router = useRouter();
  const { colors } = useAppTheme();
  const [text, setText] = useState('');
  const [meal, setMeal] = useState<MealCategory>('other');
  const [customFoods, setCustomFoods] = useState<CustomFood[]>([]);
  const [editedEntry, setEditedEntry] = useState<FoodEntry | null>(null);
  const [itemOverrides, setItemOverrides] = useState<
    Record<string, Partial<EditableItem>>
  >({});
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lookupKey, setLookupKey] = useState<string | null>(null);
  const [understoodItems, setUnderstoodItems] = useState<UnderstoodItem[] | null>(null);
  const [understoodOverrides, setUnderstoodOverrides] = useState<
    Record<number, UnderstoodOverride>
  >({});
  const [understanding, setUnderstanding] = useState(false);
  const [lookupMessage, setLookupMessage] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingFoodLookup | null>(null);
  const saveGuard = useRef(false);
  const isEditing = Boolean(entryId);

  useEffect(() => {
    let active = true;
    const showLoadError = (error: unknown) => {
      if (active) setLoadError(errorMessage(error, 'Could not load this food.'));
    };
    void Promise.all([getOnlineLookupSettings(db), readGoogleAiKey()])
      .then(([settings, key]) => {
        // Only set when typed lookup is both allowed and possible.
        if (active) setLookupKey(settings.enabled ? key : null);
      })
      .catch(showLoadError);
    void listCustomFoods(db)
      .then((foods) => {
        if (active) setCustomFoods(foods);
      })
      .catch(showLoadError);
    if (entryId) {
      void getFoodEntry(db, entryId)
        .then((entry) => {
          if (!active) return;
          if (!entry) throw new Error('This food entry no longer exists.');
          setEditedEntry(entry);
          setText(entry.food_name);
          setMeal(entry.meal_category);
        })
        .catch(showLoadError);
    }
    return () => {
      active = false;
    };
  }, [db, entryId]);

  useEffect(() => {
    if (!pendingId) return;
    let active = true;
    let loadedResult = false;
    let loadedMeal = false;
    const load = async () => {
      const lookup = await getPendingFoodLookup(db, pendingId);
      // Once a result is on screen, never overwrite the user's edits.
      if (!active || !lookup || loadedResult) return;
      setPending(lookup);
      if (!loadedMeal) setMeal(lookup.meal_category);
      loadedMeal = true;
      if (!lookup.photo_file) setText(lookup.description);
      if (lookup.result_json) {
        loadedResult = true;
        setUnderstoodItems(
          parseUnderstoodItems(JSON.parse(lookup.result_json) as unknown, allFoods),
        );
      }
    };
    const refresh = () =>
      void load().catch((error: unknown) => {
        if (active) setLoadError(errorMessage(error, 'Could not load pending food.'));
      });
    refresh();
    const unsubscribe = onLookupsChanged(refresh);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [db, pendingId]);

  const items = useMemo<EditableItem[]>(() => {
    if (pendingId || !text.trim()) return [];
    // An untouched name keeps the exact food the entry was saved with. Names such as
    // "Fried rice, without meat" would otherwise be split into several foods.
    const savedFood =
      editedEntry && text === editedEntry.food_name ? entryFoodRecord(editedEntry) : null;
    if (editedEntry && savedFood) {
      const key = `entry-${editedEntry.id}`;
      return [
        {
          key,
          rawText: text,
          foodText: text,
          foodId: savedFood.id,
          suggestionFoodId: null,
          quantity: 1,
          unit: 'g',
          grams: editedEntry.quantity_grams,
          confidence: 'high',
          food: savedFood,
          ...itemOverrides[key],
        },
      ];
    }
    const seen = new Map<string, number>();
    return parseCasualFoodText(text).map((item) => {
      // Keyed by what was typed, so edits stay with their food when text is added.
      const count = seen.get(item.rawText) ?? 0;
      seen.set(item.rawText, count + 1);
      const key = `${item.rawText}-${count}`;
      const custom = item.foodId
        ? undefined
        : customFoods.find((food) => normalize(food.name) === normalize(item.foodText));
      const food = item.foodId
        ? (findFoodById(item.foodId) ?? null)
        : custom
          ? customFoodRecord(custom)
          : null;
      return { ...item, key, food, ...itemOverrides[key] };
    });
  }, [customFoods, editedEntry, itemOverrides, pendingId, text]);

  const needsUnderstanding = items.some(
    (item) => item.food === null && item.customKcal === undefined,
  );

  useEffect(() => {
    if (isEditing || !lookupKey || !needsUnderstanding || understoodItems) return;
    if (text.trim().length > 300) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setUnderstanding(true);
      setLookupMessage(null);
      void (async () => {
        try {
          const cached = await getCachedFoodDescription(db, text);
          const results =
            cached ??
            (await understandDescription(text, allFoods, lookupKey, {
              signal: controller.signal,
            }));
          if (!cached) await cacheUnderstoodDescription(db, text, results);
          if (!controller.signal.aborted) setUnderstoodItems(results);
        } catch (error) {
          if (!controller.signal.aborted) {
            setLookupMessage(errorMessage(error, 'Food understanding is unavailable.'));
          }
        } finally {
          if (!controller.signal.aborted) setUnderstanding(false);
        }
      })();
    }, 500);
    return () => {
      clearTimeout(timer);
      controller.abort();
      setUnderstanding(false);
    };
  }, [db, isEditing, lookupKey, needsUnderstanding, text, understoodItems]);

  const updateItem = (key: string, patch: Partial<EditableItem>) => {
    setItemOverrides((current) => ({ ...current, [key]: { ...current[key], ...patch } }));
  };

  const noUnderstandingResults = understoodItems?.length === 0;
  const resolvedAiItems = understoodItems?.length
    ? understoodItems.map((item, index) => ({
        manual: false,
        ...item,
        ...understoodOverrides[index],
      }))
    : null;
  const canSave =
    !saving &&
    (pendingId
      ? pending?.status === 'ready' && resolvedAiItems !== null
      : items.length > 0 && (!isEditing || editedEntry !== null));

  const updateUnderstoodItem = (index: number, patch: UnderstoodOverride) => {
    setUnderstoodOverrides((current) => ({
      ...current,
      [index]: { ...current[index], ...patch },
    }));
  };

  const removeUnderstoodItem = (index: number) => {
    setUnderstoodItems(
      (current) => current?.filter((_, itemIndex) => itemIndex !== index) ?? null,
    );
    setUnderstoodOverrides((current) =>
      Object.fromEntries(
        Object.entries(current)
          .filter(([key]) => Number(key) !== index)
          .map(([key, value]) => [Number(key) > index ? Number(key) - 1 : key, value]),
      ),
    );
  };

  const resolveItem = async (item: EditableItem): Promise<NutritionRecord> => {
    if (item.food) return item.food;
    const name = (item.customName ?? item.foodText).trim() || item.rawText;
    if (item.customKcal === undefined) {
      throw new Error(`Enter a name and nutrition for "${item.rawText}".`);
    }
    return customFoodRecord(
      await addCustomFood(db, {
        name,
        per100g: {
          kcal: item.customKcal,
          protein: item.customProtein ?? 0,
          carbs: item.customCarbs ?? 0,
          fat: item.customFat ?? 0,
          fibre: item.customFibre ?? 0,
        },
      }),
    );
  };

  const submit = async () => {
    if (!canSave || saveGuard.current) return;
    saveGuard.current = true;
    setSaving(true);
    try {
      if (resolvedAiItems) {
        const checked = resolvedAiItems.map((item) => {
          if (!(item.estimatedGrams > 0)) {
            throw new Error(`Enter the grams for "${item.name}".`);
          }
          const localFood = item.foodId ? findFoodById(item.foodId) : undefined;
          if (!localFood && !item.per100g) {
            throw new Error(`Add nutrition values for "${item.name}" before saving.`);
          }
          return { item, localFood };
        });
        const inputs: NewFoodEntry[] = [];
        for (const { item, localFood } of checked) {
          const food =
            localFood ??
            customFoodRecord(
              await addCustomFood(db, {
                name: item.name,
                per100g:
                  item.manual && item.per100g
                    ? item.per100g
                    : validatePer100g(item.per100g),
                source: item.manual ? 'user' : 'AI estimate',
              }),
            );
          inputs.push({ food, quantityGrams: item.estimatedGrams, mealCategory: meal });
        }
        if (pendingId) {
          await confirmPendingFoodLookup(db, pendingId, inputs, meal);
          if (pending?.photo_file) deletePhoto(pending.photo_file);
        } else await addFoodEntries(db, inputs);
        router.back();
        return;
      }

      if (needsUnderstanding && lookupKey && !isEditing && !noUnderstandingResults) {
        await savePendingFoodLookup(db, text, meal);
        void runLookupQueue(db, true);
        router.back();
        return;
      }

      if (entryId && items.length !== 1) {
        throw new Error('Keep one food here. Add other foods as new entries.');
      }
      if (items.some((item) => !(item.grams > 0))) {
        throw new Error('Enter the grams for every food.');
      }
      const inputs: NewFoodEntry[] = [];
      for (const item of items) {
        inputs.push({
          food: await resolveItem(item),
          quantityGrams: item.grams,
          mealCategory: meal,
        });
      }
      if (entryId) await updateFoodEntry(db, entryId, inputs[0]);
      else await addFoodEntries(db, inputs);
      router.back();
    } catch (error) {
      Alert.alert('Could not save food', errorMessage(error, 'Please try again.'));
    } finally {
      saveGuard.current = false;
      setSaving(false);
    }
  };

  const discardPending = async () => {
    if (!pendingId) return;
    try {
      await deletePendingFoodLookup(db, pendingId);
      if (pending?.photo_file) deletePhoto(pending.photo_file);
      router.back();
    } catch (error) {
      Alert.alert('Could not discard this', errorMessage(error, 'Please try again.'));
    }
  };

  return (
    <Screen modal>
      <View style={styles.keyboard}>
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
          {isEditing ? 'Edit food' : pendingId ? 'Review food' : 'Add food'}
        </Text>
        <Text style={[styles.subtitle, { color: colors.muted }]}>
          {pending?.photo_file
            ? 'Estimate from a photo. Hidden oil, sugar and portion size may be wrong.'
            : 'Type what you ate. Exact catalogue matches work offline.'}
        </Text>
        {loadError ? (
          <Text
            accessibilityRole="alert"
            style={[styles.error, { color: colors.accent }]}
          >
            {loadError}
          </Text>
        ) : null}

        {pending?.photo_file ? (
          <Image
            accessibilityLabel="Your food photo"
            source={{ uri: photoUri(pending.photo_file) }}
            style={[styles.photo, { backgroundColor: colors.surfaceSubtle }]}
          />
        ) : (
          <TextInput
            accessibilityLabel="Casual food description"
            autoCapitalize="none"
            multiline
            placeholder="e.g. 2 shingara and dudh cha"
            placeholderTextColor={colors.muted}
            editable={!pendingId}
            onChangeText={(value) => {
              setText(value);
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
        )}

        {understanding ? (
          <Text
            accessibilityLiveRegion="polite"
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
        {pending?.status === 'pending' ? (
          <Text
            accessibilityLiveRegion="polite"
            style={[styles.lookupStatus, { color: colors.muted }]}
          >
            {pending.last_error === 'invalid'
              ? 'Google’s answer could not be used.'
              : needsUserRetry(pending)
                ? `Google rejected this. ${rejectionDetail(pending)}`
                : pendingLookupStatus(pending)}
            {' Nothing is counted until you review and save it.'}
          </Text>
        ) : null}
        {pendingId && pending && needsUserRetry(pending) ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => void retryLookup(db, pendingId)}
            style={styles.discardPending}
          >
            <Text style={[styles.discardPendingText, { color: colors.accent }]}>
              Try again
            </Text>
          </Pressable>
        ) : null}
        {noUnderstandingResults ? (
          <Text style={[styles.lookupStatus, { color: colors.muted }]}>
            {pendingId
              ? 'No food left to save. Discard this, then add the food manually.'
              : 'No food was recognised. Enter the nutrition values below.'}
          </Text>
        ) : null}
        {pendingId ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => void discardPending()}
            style={styles.discardPending}
          >
            <Text style={[styles.discardPendingText, { color: colors.accent }]}>
              {pending?.photo_file ? 'Discard photo' : 'Discard pending description'}
            </Text>
          </Pressable>
        ) : null}

        {resolvedAiItems
          ? resolvedAiItems.map((item, index) => {
              const localFood = item.foodId ? findFoodById(item.foodId) : undefined;
              const grams = item.estimatedGrams;
              // While the name is being corrected, suggest foods from the offline list.
              const choices =
                understoodOverrides[index]?.name !== undefined && !localFood
                  ? searchFoods(item.name)
                      .slice(0, 4)
                      .map((food) => ({ name: food.name, foodId: food.id }))
                  : item.alternatives;
              const food =
                localFood ??
                (item.per100g
                  ? customFoodRecord({
                      id: '',
                      name: item.name,
                      source: 'AI estimate',
                      per100g: item.per100g,
                    })
                  : null);
              const estimated =
                food && grams > 0 ? calculateNutrition(food, grams) : null;
              return (
                <View
                  key={index}
                  style={[
                    styles.itemCard,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <View style={styles.itemHeader}>
                    <Text style={[styles.itemName, { color: colors.text }]}>
                      {localFood?.name ?? item.name}
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${item.name}`}
                      hitSlop={10}
                      onPress={() => removeUnderstoodItem(index)}
                    >
                      <X color={colors.muted} size={18} />
                    </Pressable>
                  </View>
                  <Text style={[styles.suggestion, { color: colors.accent }]}>
                    {localFood
                      ? 'Local database match'
                      : item.manual
                        ? 'Your values'
                        : 'AI estimate · review before saving'}
                    {' · '}Confidence: {item.confidence}
                  </Text>
                  <TextInput
                    accessibilityLabel="Change understood food"
                    onChangeText={(value) => {
                      const replacement = findFoodByName(value);
                      updateUnderstoodItem(index, {
                        name: value,
                        foodId: replacement?.id ?? null,
                        per100g: replacement
                          ? null
                          : item.manual
                            ? item.per100g
                            : (understoodItems?.[index]?.per100g ?? null),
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
                  {choices.length > 0 ? (
                    <View style={styles.alternativeList}>
                      {choices.map((alternative) => (
                        <Pressable
                          key={`${alternative.name}-${alternative.foodId ?? 'ai'}`}
                          accessibilityRole="button"
                          onPress={() =>
                            updateUnderstoodItem(index, {
                              name: alternative.name,
                              foodId: alternative.foodId,
                              per100g: null,
                              manual: false,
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
                    <DecimalInput
                      accessibilityLabel={`${item.name} grams`}
                      onChange={(value) =>
                        updateUnderstoodItem(index, { estimatedGrams: value })
                      }
                      style={[
                        styles.gramsInput,
                        { color: colors.text, borderColor: colors.border },
                      ]}
                      value={item.estimatedGrams}
                    />
                  </View>
                  {!localFood && (!item.per100g || item.manual) ? (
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
                        <DecimalInput
                          key={key}
                          accessibilityLabel={`${label} per 100 g`}
                          onChange={(value) =>
                            updateUnderstoodItem(index, {
                              manual: true,
                              per100g: {
                                ...(item.per100g ?? {
                                  kcal: 0,
                                  protein: 0,
                                  carbs: 0,
                                  fat: 0,
                                  fibre: 0,
                                }),
                                [key]: value,
                              },
                            })
                          }
                          placeholder={`${label} per 100 g`}
                          placeholderTextColor={colors.muted}
                          style={[
                            styles.field,
                            { color: colors.text, borderColor: colors.border },
                          ]}
                          value={item.per100g?.[key]}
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
                      {localFood
                        ? 'local estimate'
                        : item.manual
                          ? 'your values'
                          : 'AI estimate'}
                    </Text>
                  ) : null}
                </View>
              );
            })
          : items.map((item) => {
              const nutrition = item.food
                ? calculateNutrition(item.food, item.grams)
                : null;
              return (
                <View
                  key={item.key}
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
                      <TextInput
                        accessibilityLabel="Change food"
                        onChangeText={(value) => {
                          const replacement = findFoodByName(value);
                          if (replacement) updateItem(item.key, { food: replacement });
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
                            if (suggestion) updateItem(item.key, { food: suggestion });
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
                          updateItem(item.key, { customName: value });
                        }}
                        style={[
                          styles.field,
                          { color: colors.text, borderColor: colors.border },
                        ]}
                        value={item.customName ?? item.foodText}
                      />
                      {(
                        [
                          ['kcal', 'customKcal'],
                          ['protein g', 'customProtein'],
                          ['carbs g', 'customCarbs'],
                          ['fat g', 'customFat'],
                          ['fibre g', 'customFibre'],
                        ] as const
                      ).map(([label, key]) => (
                        <DecimalInput
                          key={key}
                          accessibilityLabel={`${label} per 100 g`}
                          value={item[key]}
                          placeholder={`${label} per 100 g`}
                          placeholderTextColor={colors.muted}
                          onChange={(value) => updateItem(item.key, { [key]: value })}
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
                    <DecimalInput
                      accessibilityLabel={`${item.food?.name ?? item.rawText} grams`}
                      onChange={(value) => updateItem(item.key, { grams: value })}
                      style={[
                        styles.gramsInput,
                        { color: colors.text, borderColor: colors.border },
                      ]}
                      value={item.grams}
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
          accessibilityState={{ disabled: !canSave }}
          disabled={!canSave}
          onPress={() => void submit()}
          style={[
            styles.saveButton,
            {
              backgroundColor: canSave ? colors.accent : colors.muted,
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
      </View>
    </Screen>
  );
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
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
  photo: { width: '100%', height: 200, borderRadius: 16 },
  itemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  itemName: { flexShrink: 1, fontSize: 14, fontWeight: '700' },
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
