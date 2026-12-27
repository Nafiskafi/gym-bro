import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Check, ChevronLeft } from 'lucide-react-native';
import { useCallback, useMemo, useRef, useState } from 'react';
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
  allFoods,
  calculateNutrition,
  findFoodById,
  type NutritionRecord,
} from '@/nutrition/catalog';
import { parseCasualFoodText, type ParsedFoodItem } from '@/nutrition/parse';
import { useAppTheme } from '@/providers/ThemePreferenceProvider';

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
  const { entryId } = useLocalSearchParams<{ entryId?: string }>();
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
  const saveGuard = useRef(false);
  const isEditing = Boolean(entryId);

  useFocusEffect(
    useCallback(() => {
      let active = true;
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
      return () => {
        active = false;
      };
    }, [db, entryId]),
  );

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
            source: 'user',
            per100gSourceId: 'user',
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

  const submit = async () => {
    if (items.length === 0 || saving || saveGuard.current) return;
    saveGuard.current = true;
    setSaving(true);
    try {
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
              source: 'user',
              per100gSourceId: 'user',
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
          Type what you ate. Everything stays on this device.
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
          onChangeText={setText}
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

        {items.map((item, index) => {
          const nutrition = item.food ? calculateNutrition(item.food, item.grams) : null;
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
                <Text style={[styles.quantityLabel, { color: colors.muted }]}>Grams</Text>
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
                  {nutrition.carbohydratesGrams} g carbs · {nutrition.fatGrams} g fat ·
                  estimate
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
          accessibilityState={{ disabled: items.length === 0 || saving }}
          disabled={items.length === 0 || saving}
          onPress={() => void submit()}
          style={[
            styles.saveButton,
            {
              backgroundColor:
                items.length === 0 || saving ? colors.muted : colors.accent,
            },
          ]}
        >
          <Check color={colors.white} size={18} />
          <Text style={styles.saveButtonText}>
            {saving ? 'Saving…' : isEditing ? 'Save changes' : 'Save all'}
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
