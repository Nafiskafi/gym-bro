import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Check, ChevronLeft, Search } from 'lucide-react-native';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Screen } from '@/components/Screen';
import {
  addFoodEntry,
  updateFoodEntry,
  type FoodEntry,
  type MealCategory,
} from '@/database/foodEntries';
import {
  calculateNutrition,
  searchFoods,
  starterFoods,
  type NutritionRecord,
} from '@/nutrition/catalog';
import { useAppTheme } from '@/providers/ThemePreferenceProvider';

const meals: { value: MealCategory; label: string }[] = [
  { value: 'breakfast', label: 'Breakfast' },
  { value: 'lunch', label: 'Lunch' },
  { value: 'dinner', label: 'Dinner' },
  { value: 'snacks', label: 'Snacks' },
  { value: 'other', label: 'Other' },
];

export default function FoodEntryScreen(): React.JSX.Element {
  const { entryId } = useLocalSearchParams<{ entryId?: string }>();
  const db = useSQLiteContext();
  const router = useRouter();
  const { colors } = useAppTheme();
  const [query, setQuery] = useState('');
  const [selectedFood, setSelectedFood] = useState<NutritionRecord | null>(null);
  const [quantity, setQuantity] = useState('100');
  const [meal, setMeal] = useState<MealCategory>('other');
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const saveGuard = useRef(false);
  const isEditing = Boolean(entryId);

  useFocusEffect(
    useCallback(() => {
      if (!entryId) return;
      let active = true;
      void db
        .getFirstAsync<FoodEntry>(
          `SELECT id, food_name, consumed_at, local_date, meal_category,
                  quantity_grams, calories_kcal, protein_grams,
                  carbohydrates_grams, fat_grams, fibre_grams,
                  nutrition_method, source_id, note
             FROM food_entries WHERE id = ?`,
          entryId,
        )
        .then((entry) => {
          if (!active) return;
          if (!entry) {
            setLoadError('This food entry could not be found.');
            return;
          }
          const match = starterFoods.find((food) => food.name === entry.food_name);
          if (!match) {
            setLoadError(
              'This entry uses a custom food that is not available in the starter catalogue.',
            );
            return;
          }
          setSelectedFood(match);
          setQuery(match.name);
          setQuantity(String(entry.quantity_grams));
          setMeal(entry.meal_category);
        })
        .catch((error: unknown) => {
          if (active) {
            setLoadError(
              error instanceof Error ? error.message : 'Could not load this entry.',
            );
          }
        });
      return () => {
        active = false;
      };
    }, [db, entryId]),
  );

  const quantityGrams = Number(quantity);
  const validQuantity =
    quantity.trim() !== '' &&
    Number.isFinite(quantityGrams) &&
    quantityGrams > 0 &&
    quantityGrams <= 10000;
  const preview = useMemo(
    () =>
      selectedFood && validQuantity
        ? calculateNutrition(selectedFood, quantityGrams)
        : null,
    [quantityGrams, selectedFood, validQuantity],
  );
  const results = useMemo(() => searchFoods(query).slice(0, 6), [query]);

  const submit = async () => {
    if (!selectedFood || !validQuantity || saving || saveGuard.current) return;
    saveGuard.current = true;
    setSaving(true);
    try {
      if (entryId) {
        await updateFoodEntry(db, entryId, {
          food: selectedFood,
          quantityGrams,
          mealCategory: meal,
        });
      } else {
        await addFoodEntry(db, {
          food: selectedFood,
          quantityGrams,
          mealCategory: meal,
        });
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
          {isEditing ? 'Edit food' : 'Add food'}
        </Text>
        <Text style={[styles.subtitle, { color: colors.muted }]}>
          Search the offline catalogue and adjust the amount you ate.
        </Text>

        {loadError ? (
          <Text
            accessibilityRole="alert"
            style={[styles.error, { color: colors.accent }]}
          >
            {loadError}
          </Text>
        ) : null}

        <Text style={[styles.fieldLabel, { color: colors.text }]}>Food</Text>
        <View
          style={[
            styles.searchBox,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Search color={colors.muted} size={18} />
          <TextInput
            accessibilityLabel="Search foods"
            autoCapitalize="none"
            onChangeText={(text) => {
              setQuery(text);
              if (selectedFood?.name !== text) setSelectedFood(null);
            }}
            placeholder="Search foods"
            placeholderTextColor={colors.muted}
            returnKeyType="search"
            style={[styles.searchInput, { color: colors.text }]}
            value={query}
          />
        </View>

        {!selectedFood ? (
          <View style={styles.results}>
            {results.map((food) => (
              <Pressable
                key={food.id}
                accessibilityRole="button"
                onPress={() => {
                  setSelectedFood(food);
                  setQuery(food.name);
                }}
                style={({ pressed }) => [
                  styles.foodResult,
                  {
                    borderBottomColor: colors.border,
                    backgroundColor: pressed ? colors.surfaceSubtle : colors.surface,
                  },
                ]}
              >
                <View style={styles.foodCopy}>
                  <Text style={[styles.foodName, { color: colors.text }]}>
                    {food.name}
                  </Text>
                  <Text style={[styles.foodMeta, { color: colors.muted }]}>
                    {food.basis === 'dish-estimate'
                      ? 'Approximate cooked-dish estimate'
                      : 'Approximate generic-food estimate'}
                  </Text>
                </View>
                <Text style={[styles.foodCalories, { color: colors.muted }]}>
                  {food.caloriesKcal} kcal / 100 g
                </Text>
              </Pressable>
            ))}
            {results.length === 0 ? (
              <Text style={[styles.emptySearch, { color: colors.muted }]}>
                No match in the offline starter catalogue.
              </Text>
            ) : null}
          </View>
        ) : (
          <>
            <View style={[styles.selectedFood, { backgroundColor: colors.accentSoft }]}>
              <Check color={colors.accent} size={17} />
              <Text style={[styles.selectedText, { color: colors.accent }]}>
                {selectedFood.name}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setSelectedFood(null);
                  setQuery('');
                }}
              >
                <Text style={[styles.changeText, { color: colors.accent }]}>Change</Text>
              </Pressable>
            </View>

            <Text
              style={[styles.fieldLabel, styles.quantityLabel, { color: colors.text }]}
            >
              Amount
            </Text>
            <View
              style={[
                styles.quantityInputWrap,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <TextInput
                accessibilityLabel="Quantity in grams"
                keyboardType="decimal-pad"
                onChangeText={setQuantity}
                selectTextOnFocus
                style={[styles.quantityInput, { color: colors.text }]}
                value={quantity}
              />
              <Text style={[styles.gramsText, { color: colors.muted }]}>grams</Text>
            </View>
            {!validQuantity ? (
              <Text style={[styles.validation, { color: colors.accent }]}>
                Enter an amount greater than 0 and no more than 10,000 g.
              </Text>
            ) : null}

            <Text style={[styles.fieldLabel, styles.mealLabel, { color: colors.text }]}>
              Meal
            </Text>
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
                        borderColor: active ? colors.accentSoft : colors.border,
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

            {preview ? (
              <View
                style={[
                  styles.preview,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.previewTitle, { color: colors.text }]}>
                  Approximate nutrition
                </Text>
                <Text style={[styles.previewText, { color: colors.muted }]}>
                  {preview.caloriesKcal} kcal · {preview.proteinGrams} g protein ·{' '}
                  {preview.carbohydratesGrams} g carbs · {preview.fatGrams} g fat ·{' '}
                  {preview.fibreGrams} g fibre
                </Text>
              </View>
            ) : null}

            <Text style={[styles.disclaimer, { color: colors.muted }]}>
              Starter catalogue values are rough estimates, not verified database results.
              Recipes and preparation vary. This is not medical advice.
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: !validQuantity || saving }}
              disabled={!validQuantity || saving}
              onPress={() => void submit()}
              style={[
                styles.saveButton,
                {
                  backgroundColor:
                    !validQuantity || saving ? colors.muted : colors.accent,
                },
              ]}
            >
              <Check color={colors.white} size={18} />
              <Text style={styles.saveButtonText}>
                {saving ? 'Saving…' : isEditing ? 'Save changes' : 'Add to today'}
              </Text>
            </Pressable>
          </>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  keyboard: { flex: 1 },
  back: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 2 },
  backText: { fontSize: 13, fontWeight: '600' },
  title: { fontSize: 28, lineHeight: 35, fontWeight: '700', marginTop: 9 },
  subtitle: { fontSize: 13, lineHeight: 19, marginTop: 3, marginBottom: 24 },
  error: { fontSize: 13, lineHeight: 18, marginBottom: 10 },
  fieldLabel: { fontSize: 13, fontWeight: '700', marginBottom: 8 },
  searchBox: {
    minHeight: 49,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  searchInput: { flex: 1, minHeight: 46, fontSize: 14 },
  results: { marginTop: 5 },
  foodResult: {
    minHeight: 61,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
  },
  foodCopy: { flex: 1 },
  foodName: { fontSize: 13, fontWeight: '600' },
  foodMeta: { fontSize: 10, marginTop: 3 },
  foodCalories: { fontSize: 10, textAlign: 'right' },
  emptySearch: { fontSize: 13, textAlign: 'center', paddingVertical: 22 },
  selectedFood: {
    minHeight: 47,
    borderRadius: 13,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  selectedText: { flex: 1, fontSize: 13, fontWeight: '700' },
  changeText: { fontSize: 12, fontWeight: '600', padding: 8 },
  quantityLabel: { marginTop: 22 },
  quantityInputWrap: {
    minHeight: 50,
    borderWidth: 1,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 13,
  },
  quantityInput: { flex: 1, minHeight: 48, fontSize: 17, fontWeight: '600' },
  gramsText: { fontSize: 13 },
  validation: { fontSize: 11, marginTop: 6 },
  mealLabel: { marginTop: 20 },
  mealOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  mealOption: {
    minHeight: 36,
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  mealOptionText: { fontSize: 11, fontWeight: '600' },
  preview: { borderWidth: 1, borderRadius: 15, padding: 13, marginTop: 20 },
  previewTitle: { fontSize: 12, fontWeight: '700' },
  previewText: { fontSize: 11, lineHeight: 17, marginTop: 5 },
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
