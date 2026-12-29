import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { CalendarDays, ChevronRight } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/Screen';
import {
  listFoodEntries,
  listFoodEntryDates,
  sumNutrition,
  type FoodEntry,
} from '@/database/foodEntries';
import { formatLocalDate, localDateKey } from '@/nutrition/catalog';
import { useAppTheme } from '@/providers/ThemePreferenceProvider';

export default function HistoryScreen(): React.JSX.Element {
  const { colors } = useAppTheme();
  const db = useSQLiteContext();
  const router = useRouter();
  const [dates, setDates] = useState<string[]>([]);
  const [selectedDate, setSelectedDate] = useState(localDateKey(new Date()));
  const [entries, setEntries] = useState<FoodEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  const loadDates = useCallback(async () => {
    try {
      setDates(await listFoodEntryDates(db));
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load history.');
    }
  }, [db]);

  const loadSelectedDate = useCallback(
    async (date: string) => {
      try {
        setEntries(await listFoodEntries(db, date));
        setError(null);
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : 'Could not load this day.');
      }
    },
    [db],
  );

  useFocusEffect(
    useCallback(() => {
      void loadDates();
      void loadSelectedDate(selectedDate);
    }, [loadDates, loadSelectedDate, selectedDate]),
  );

  const totals = sumNutrition(entries);
  const meals = ['breakfast', 'lunch', 'dinner', 'snacks', 'other'] as const;

  return (
    <Screen>
      <View style={styles.header}>
        <Text style={[styles.eyebrow, { color: colors.accent }]}>YOUR JOURNEY</Text>
        <Text style={[styles.title, { color: colors.text }]}>History</Text>
        <Text style={[styles.subtitle, { color: colors.muted }]}>
          Your saved food logs and daily nutrition totals.
        </Text>
      </View>

      {dates.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.dateChips}
        >
          {dates.map((date) => {
            const active = selectedDate === date;
            return (
              <Pressable
                key={date}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setSelectedDate(date)}
                style={[
                  styles.dateChip,
                  {
                    backgroundColor: active ? colors.accent : colors.surface,
                    borderColor: active ? colors.accent : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.dateChipText,
                    { color: active ? colors.white : colors.text },
                  ]}
                >
                  {date === localDateKey(new Date())
                    ? 'Today'
                    : formatLocalDate(date).split(',')[0]}
                </Text>
                <Text
                  style={[
                    styles.dateChipDetail,
                    { color: active ? colors.white : colors.muted },
                  ]}
                >
                  {date.slice(5)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {error ? (
        <View
          accessibilityRole="alert"
          style={[styles.emptyCard, { backgroundColor: colors.surface }]}
        >
          <Text style={[styles.emptyTitle, { color: colors.text }]}>
            Could not load history
          </Text>
          <Text style={[styles.emptyBody, { color: colors.muted }]}>{error}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              void loadDates();
              void loadSelectedDate(selectedDate);
            }}
          >
            <Text style={[styles.retryText, { color: colors.accent }]}>Try again</Text>
          </Pressable>
        </View>
      ) : entries.length === 0 ? (
        <View
          style={[
            styles.emptyCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={[styles.iconWell, { backgroundColor: colors.accentSoft }]}>
            <CalendarDays color={colors.accent} size={22} strokeWidth={1.9} />
          </View>
          <Text style={[styles.emptyTitle, { color: colors.text }]}>
            {dates.length === 0 ? 'Your food history starts here' : 'No food logged'}
          </Text>
          <Text style={[styles.emptyBody, { color: colors.muted }]}>
            {dates.length === 0
              ? 'Add food from Today to see daily totals and revisit past days here.'
              : `There are no entries for ${formatLocalDate(selectedDate)}.`}
          </Text>
        </View>
      ) : (
        <>
          <View style={styles.reportHeading}>
            <Text style={[styles.reportDate, { color: colors.text }]}>
              {formatLocalDate(selectedDate)}
            </Text>
            <Text style={[styles.estimateBadge, { color: colors.muted }]}>
              Approximate values
            </Text>
          </View>
          <View style={[styles.summaryCard, { backgroundColor: colors.surface }]}>
            <Text style={[styles.calories, { color: colors.text }]}>
              {Math.round(totals.caloriesKcal).toLocaleString()}
              <Text style={[styles.kcal, { color: colors.muted }]}> kcal</Text>
            </Text>
            <View style={[styles.divider, { backgroundColor: colors.border }]} />
            <View style={styles.macroRow}>
              <Macro label="Protein" value={totals.proteinGrams} color={colors.protein} />
              <Macro
                label="Carbs"
                value={totals.carbohydratesGrams}
                color={colors.carbohydrate}
              />
              <Macro label="Fat" value={totals.fatGrams} color={colors.fat} />
              <Macro label="Fibre" value={totals.fibreGrams} color={colors.accent} />
            </View>
          </View>
          <Text style={[styles.sectionLabel, { color: colors.muted }]}>MEALS</Text>
          {meals.map((meal) => {
            const mealEntries = entries.filter((entry) => entry.meal_category === meal);
            if (mealEntries.length === 0) return null;
            const calories = mealEntries.reduce(
              (sum, entry) => sum + (entry.calories_kcal ?? 0),
              0,
            );
            return (
              <View
                key={meal}
                style={[
                  styles.mealCard,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <View style={styles.mealHeader}>
                  <Text style={[styles.mealTitle, { color: colors.text }]}>
                    {meal[0].toUpperCase() + meal.slice(1)}
                  </Text>
                  <Text style={[styles.mealCalories, { color: colors.muted }]}>
                    {Math.round(calories)} kcal
                  </Text>
                </View>
                {mealEntries.map((entry) => (
                  <Pressable
                    key={entry.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Edit ${entry.food_name}`}
                    onPress={() =>
                      router.push({
                        pathname: '/food-entry',
                        params: { entryId: entry.id },
                      })
                    }
                    style={[styles.foodRow, { borderTopColor: colors.border }]}
                  >
                    <View style={styles.foodCopy}>
                      <Text style={[styles.foodName, { color: colors.text }]}>
                        {entry.food_name}
                      </Text>
                      <Text style={[styles.foodAmount, { color: colors.muted }]}>
                        {entry.quantity_grams} g
                      </Text>
                    </View>
                    <Text style={[styles.foodCalories, { color: colors.muted }]}>
                      {Math.round(entry.calories_kcal ?? 0)} kcal
                    </Text>
                    <ChevronRight color={colors.muted} size={15} />
                  </Pressable>
                ))}
              </View>
            );
          })}
          <Text style={[styles.disclaimer, { color: colors.muted }]}>
            Nutrition figures are estimates. Actual values depend on ingredients and
            preparation.
          </Text>
        </>
      )}
    </Screen>
  );
}

function Macro({
  label,
  value,
  color,
}: {
  label: string;
  value: number;
  color: string;
}): React.JSX.Element {
  const { colors } = useAppTheme();
  return (
    <View style={styles.macro}>
      <View style={styles.macroLabel}>
        <View style={[styles.macroDot, { backgroundColor: color }]} />
        <Text style={[styles.macroName, { color: colors.muted }]}>{label}</Text>
      </View>
      <Text style={[styles.macroValue, { color: colors.text }]}>
        {value.toFixed(1)} g
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { marginTop: 16, marginBottom: 23 },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.4 },
  title: { fontSize: 30, lineHeight: 38, fontWeight: '700', marginTop: 7 },
  subtitle: { fontSize: 14, lineHeight: 20, marginTop: 3 },
  dateChips: { gap: 8, paddingRight: 20, paddingBottom: 20 },
  dateChip: {
    minWidth: 75,
    borderWidth: 1,
    borderRadius: 13,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  dateChipText: { fontSize: 11, fontWeight: '700' },
  dateChipDetail: { fontSize: 10, marginTop: 3 },
  emptyCard: {
    alignItems: 'center',
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 28,
    paddingVertical: 34,
  },
  iconWell: {
    width: 52,
    height: 52,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 17,
  },
  emptyTitle: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
  emptyBody: { fontSize: 13, lineHeight: 20, textAlign: 'center', marginTop: 8 },
  retryText: { minHeight: 44, padding: 12, fontSize: 13, fontWeight: '700' },
  reportHeading: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  reportDate: { fontSize: 16, fontWeight: '700' },
  estimateBadge: { fontSize: 10 },
  summaryCard: { borderRadius: 19, padding: 16, marginBottom: 24 },
  calories: { fontSize: 32, fontWeight: '700' },
  kcal: { fontSize: 14, fontWeight: '500' },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 14 },
  macroRow: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 },
  macro: { width: '50%' },
  macroLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  macroDot: { width: 7, height: 7, borderRadius: 4 },
  macroName: { fontSize: 11 },
  macroValue: { fontSize: 14, fontWeight: '700', marginTop: 5, marginLeft: 13 },
  sectionLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 1.2, marginBottom: 9 },
  mealCard: { borderRadius: 17, borderWidth: 1, paddingHorizontal: 14, marginBottom: 10 },
  mealHeader: {
    minHeight: 43,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  mealTitle: { fontSize: 13, fontWeight: '700' },
  mealCalories: { fontSize: 11 },
  foodRow: {
    minHeight: 50,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  foodCopy: { flex: 1 },
  foodName: { fontSize: 12, fontWeight: '600' },
  foodAmount: { fontSize: 10, marginTop: 3 },
  foodCalories: { fontSize: 11 },
  disclaimer: { fontSize: 10, lineHeight: 15, marginTop: 9, marginBottom: 14 },
});
