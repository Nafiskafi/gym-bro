import { Link, useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import {
  Camera,
  ChevronRight,
  CirclePlus,
  Flame,
  Sparkles,
  Trash2,
} from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/Screen';
import { SectionTitle } from '@/components/SectionTitle';
import {
  deleteFoodEntry,
  listFoodEntries,
  sumNutrition,
  type FoodEntry,
  type MealCategory,
} from '@/database/foodEntries';
import { listPendingFoodLookups, type PendingFoodLookup } from '@/database/textLookup';
import { formatLocalDate, localDateKey } from '@/nutrition/catalog';
import { useAppTheme } from '@/providers/ThemePreferenceProvider';

const mealSections: { value: MealCategory; label: string }[] = [
  { value: 'breakfast', label: 'Breakfast' },
  { value: 'lunch', label: 'Lunch' },
  { value: 'dinner', label: 'Dinner' },
  { value: 'snacks', label: 'Snacks' },
  { value: 'other', label: 'Other' },
];

export default function TodayScreen(): React.JSX.Element {
  const { colors } = useAppTheme();
  const router = useRouter();
  const db = useSQLiteContext();
  const [dateKey, setDateKey] = useState(localDateKey(new Date()));
  const [entries, setEntries] = useState<FoodEntry[]>([]);
  const [pendingLookups, setPendingLookups] = useState<PendingFoodLookup[]>([]);
  const [error, setError] = useState<string | null>(null);
  const greeting = (() => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  })();
  const totals = sumNutrition(entries);
  const macroEnergy = [
    { key: 'protein', value: totals.proteinGrams * 4, color: colors.protein },
    {
      key: 'carbohydrate',
      value: totals.carbohydratesGrams * 4,
      color: colors.carbohydrate,
    },
    { key: 'fat', value: totals.fatGrams * 9, color: colors.fat },
  ];
  const macroEnergyTotal = macroEnergy.reduce((sum, item) => sum + item.value, 0);

  const refresh = useCallback(async () => {
    const nextDate = localDateKey(new Date());
    setDateKey(nextDate);
    try {
      const [todaysEntries, pending] = await Promise.all([
        listFoodEntries(db, nextDate),
        listPendingFoodLookups(db, nextDate),
      ]);
      setEntries(todaysEntries);
      setPendingLookups(pending);
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load today’s log.');
    }
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const removeEntry = (entry: FoodEntry) => {
    Alert.alert('Remove food?', `Remove ${entry.food_name} from today’s log?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          void deleteFoodEntry(db, entry.id)
            .then(refresh)
            .catch((caught: unknown) =>
              Alert.alert(
                'Could not remove food',
                caught instanceof Error ? caught.message : 'Please try again.',
              ),
            );
        },
      },
    ]);
  };

  const macroCards = [
    { label: 'Protein', value: totals.proteinGrams, colorKey: 'protein' as const },
    {
      label: 'Carbs',
      value: totals.carbohydratesGrams,
      colorKey: 'carbohydrate' as const,
    },
    { label: 'Fat', value: totals.fatGrams, colorKey: 'fat' as const },
  ];

  return (
    <Screen>
      <View style={styles.brandRow}>
        <View>
          <Text style={[styles.brand, { color: colors.text }]}>GYM BRO</Text>
          <Text style={[styles.tagline, { color: colors.muted }]}>
            Know what you eat.
          </Text>
        </View>
        <View style={[styles.brandMark, { backgroundColor: colors.accentSoft }]}>
          <Sparkles size={19} color={colors.accent} strokeWidth={2} />
        </View>
      </View>

      <View style={styles.greetingBlock}>
        <Text style={[styles.greeting, { color: colors.text }]}>{greeting}</Text>
        <Text style={[styles.date, { color: colors.muted }]}>
          {formatLocalDate(dateKey)}
        </Text>
      </View>

      <View style={[styles.calorieCard, { backgroundColor: colors.surface }]}>
        <View style={styles.calorieHeading}>
          <View>
            <Text style={[styles.overline, { color: colors.muted }]}>TODAY'S INTAKE</Text>
            <View style={styles.calorieNumberRow}>
              <Text style={[styles.calorieNumber, { color: colors.text }]}>
                {Math.round(totals.caloriesKcal).toLocaleString()}
              </Text>
              <Text style={[styles.calorieUnit, { color: colors.muted }]}>kcal</Text>
            </View>
            <Text style={[styles.calorieCaption, { color: colors.muted }]}>
              from {entries.length} {entries.length === 1 ? 'food' : 'foods'} logged
            </Text>
          </View>
          <View style={[styles.flameBadge, { backgroundColor: colors.accentSoft }]}>
            <Flame color={colors.accent} size={23} strokeWidth={2} />
          </View>
        </View>
        <View
          accessibilityLabel="Estimated calorie split across protein, carbohydrates, and fat"
          style={[styles.macroTrack, { backgroundColor: colors.surfaceSubtle }]}
        >
          {macroEnergy.map((item) => (
            <View
              key={item.key}
              style={[
                styles.macroProgress,
                {
                  width:
                    macroEnergyTotal > 0
                      ? `${(item.value / macroEnergyTotal) * 100}%`
                      : '0%',
                  backgroundColor: item.color,
                },
              ]}
            />
          ))}
        </View>
        <Text style={[styles.trackCaption, { color: colors.muted }]}>
          Estimated calorie split · no daily goal set
        </Text>
      </View>

      <View style={styles.macroRow}>
        {macroCards.map((macro) => (
          <View
            key={macro.label}
            style={[styles.macroCard, { backgroundColor: colors.surface }]}
          >
            <View style={styles.macroLabelRow}>
              <View
                style={[styles.macroDot, { backgroundColor: colors[macro.colorKey] }]}
              />
              <Text style={[styles.macroLabel, { color: colors.muted }]}>
                {macro.label}
              </Text>
            </View>
            <Text style={[styles.macroValue, { color: colors.text }]}>
              {macro.value.toFixed(1)}
              <Text style={[styles.macroUnit, { color: colors.muted }]}> g</Text>
            </Text>
          </View>
        ))}
      </View>

      <SectionTitle title="Add to your day" />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Photo food recognition is not available yet"
        onPress={() =>
          Alert.alert(
            'Photo analysis is not included',
            'This test release supports offline food entry and optional AI text lookup. You can log food manually while offline.',
          )
        }
        style={({ pressed }) => [
          styles.photoButton,
          { backgroundColor: pressed ? colors.accentPressed : colors.accent },
        ]}
      >
        <Camera color={colors.white} size={21} strokeWidth={2.2} />
        <Text style={styles.photoButtonText}>Take Food Photo</Text>
        <Text style={styles.soonLabel}>COMING LATER</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Enter food manually"
        onPress={() => router.push('/food-entry')}
        style={({ pressed }) => [
          styles.manualButton,
          {
            borderColor: colors.border,
            backgroundColor: pressed ? colors.surfaceSubtle : colors.surface,
          },
        ]}
      >
        <CirclePlus color={colors.accent} size={20} strokeWidth={2} />
        <Text style={[styles.manualButtonText, { color: colors.text }]}>
          Enter Food Manually
        </Text>
        <ChevronRight color={colors.muted} size={18} />
      </Pressable>

      <View style={styles.timelineHeading}>
        <SectionTitle title="Today's food" detail={`${entries.length} items`} />
      </View>
      {pendingLookups.length > 0 ? (
        <View style={[styles.pendingCard, { backgroundColor: colors.surface }]}>
          <Text style={[styles.pendingTitle, { color: colors.text }]}>
            Waiting for your confirmation
          </Text>
          <Text style={[styles.pendingDescription, { color: colors.muted }]}>
            Pending estimates are not included in today’s nutrition totals.
          </Text>
          {pendingLookups.map((lookup) => (
            <Pressable
              key={lookup.id}
              accessibilityRole="button"
              onPress={() =>
                router.push({
                  pathname: '/food-entry',
                  params: { pendingId: lookup.id },
                })
              }
              style={[styles.pendingRow, { borderTopColor: colors.border }]}
            >
              <View style={styles.pendingCopy}>
                <Text
                  numberOfLines={2}
                  style={[styles.entryName, { color: colors.text }]}
                >
                  {lookup.description}
                </Text>
                <Text style={[styles.entryMeta, { color: colors.muted }]}>
                  {lookup.status === 'ready'
                    ? 'Ready to review'
                    : 'Understanding pending'}
                </Text>
              </View>
              <ChevronRight color={colors.accent} size={18} />
            </Pressable>
          ))}
        </View>
      ) : null}
      {error ? (
        <View
          accessibilityRole="alert"
          style={[styles.emptyFoodCard, { backgroundColor: colors.surface }]}
        >
          <Text style={[styles.emptyTitle, { color: colors.text }]}>
            Could not load food history
          </Text>
          <Text style={[styles.emptyDescription, { color: colors.muted }]}>{error}</Text>
          <Pressable accessibilityRole="button" onPress={() => void refresh()}>
            <Text style={[styles.retryText, { color: colors.accent }]}>Try again</Text>
          </Pressable>
        </View>
      ) : entries.length === 0 ? (
        <View
          style={[
            styles.emptyFoodCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={[styles.emptyIcon, { backgroundColor: colors.surfaceSubtle }]}>
            <CirclePlus color={colors.muted} size={20} />
          </View>
          <Text style={[styles.emptyTitle, { color: colors.text }]}>
            Your food timeline starts here
          </Text>
          <Text style={[styles.emptyDescription, { color: colors.muted }]}>
            Search the offline food catalogue and add your first meal.
          </Text>
        </View>
      ) : (
        <View style={[styles.timeline, { backgroundColor: colors.surface }]}>
          {mealSections.map((section) => {
            const mealEntries = entries.filter(
              (entry) => entry.meal_category === section.value,
            );
            if (mealEntries.length === 0) return null;
            const mealCalories = mealEntries.reduce(
              (sum, entry) => sum + (entry.calories_kcal ?? 0),
              0,
            );
            return (
              <View key={section.value} style={styles.mealSection}>
                <View style={styles.mealHeader}>
                  <Text style={[styles.mealTitle, { color: colors.text }]}>
                    {section.label}
                  </Text>
                  <Text style={[styles.mealCalories, { color: colors.muted }]}>
                    {Math.round(mealCalories)} kcal
                  </Text>
                </View>
                {mealEntries.map((entry) => (
                  <View
                    key={entry.id}
                    style={[styles.entryRow, { borderTopColor: colors.border }]}
                  >
                    <Link
                      href={{ pathname: '../food-entry', params: { entryId: entry.id } }}
                      asChild
                    >
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Edit ${entry.food_name}, ${entry.quantity_grams} grams`}
                        style={styles.entryContent}
                      >
                        <Text style={[styles.entryName, { color: colors.text }]}>
                          {entry.food_name}
                        </Text>
                        <Text style={[styles.entryMeta, { color: colors.muted }]}>
                          {entry.quantity_grams} g ·{' '}
                          {Math.round(entry.calories_kcal ?? 0)} kcal
                        </Text>
                      </Pressable>
                    </Link>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${entry.food_name}`}
                      onPress={() => removeEntry(entry)}
                      style={styles.removeButton}
                    >
                      <Trash2 color={colors.muted} size={17} />
                    </Pressable>
                  </View>
                ))}
              </View>
            );
          })}
        </View>
      )}

      <Link href="/(tabs)/history" asChild>
        <Pressable accessibilityRole="button" style={styles.reportLink}>
          <Text style={[styles.reportLinkText, { color: colors.accent }]}>
            Daily nutrition history
          </Text>
          <ChevronRight color={colors.accent} size={17} />
        </Pressable>
      </Link>
    </Screen>
  );
}

const styles = StyleSheet.create({
  brandRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brand: { fontSize: 15, fontWeight: '900', letterSpacing: 1.7 },
  tagline: { fontSize: 12, marginTop: 2 },
  brandMark: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  greetingBlock: { marginTop: 28, marginBottom: 18 },
  greeting: { fontSize: 25, lineHeight: 31, fontWeight: '700', letterSpacing: -0.5 },
  date: { fontSize: 14, marginTop: 4 },
  calorieCard: {
    borderRadius: 22,
    padding: 20,
    shadowColor: '#102016',
    shadowOpacity: 0.04,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 2,
  },
  calorieHeading: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  overline: { fontSize: 10, fontWeight: '700', letterSpacing: 1.2 },
  calorieNumberRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 8 },
  calorieNumber: { fontSize: 43, lineHeight: 49, fontWeight: '700' },
  calorieUnit: { fontSize: 15, marginLeft: 7, fontWeight: '600' },
  calorieCaption: { fontSize: 12, marginTop: 1 },
  flameBadge: {
    width: 43,
    height: 43,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  macroTrack: { height: 8, borderRadius: 6, overflow: 'hidden', marginTop: 23 },
  macroProgress: { height: '100%', borderRadius: 6 },
  trackCaption: { fontSize: 11, marginTop: 9 },
  macroRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  macroCard: {
    flex: 1,
    minHeight: 75,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  macroLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  macroDot: { width: 7, height: 7, borderRadius: 4 },
  macroLabel: { fontSize: 11, fontWeight: '500' },
  macroValue: { fontSize: 20, lineHeight: 24, fontWeight: '700', marginTop: 6 },
  macroUnit: { fontSize: 12, fontWeight: '500' },
  photoButton: {
    minHeight: 56,
    borderRadius: 16,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  photoButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700', flex: 1 },
  soonLabel: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.8,
    opacity: 0.85,
  },
  manualButton: {
    minHeight: 54,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    marginTop: 10,
  },
  manualButtonText: { flex: 1, fontSize: 14, fontWeight: '600' },
  timelineHeading: { marginTop: 2 },
  emptyFoodCard: {
    minHeight: 164,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 26,
    paddingVertical: 20,
  },
  emptyIcon: {
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 11,
  },
  emptyTitle: { textAlign: 'center', fontSize: 14, fontWeight: '700' },
  emptyDescription: {
    textAlign: 'center',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 5,
    maxWidth: 260,
  },
  retryText: { fontSize: 13, fontWeight: '700', marginTop: 12, padding: 8 },
  timeline: { borderRadius: 18, paddingHorizontal: 15 },
  pendingCard: {
    borderRadius: 18,
    paddingHorizontal: 15,
    paddingTop: 14,
    marginBottom: 12,
  },
  pendingTitle: { fontSize: 13, fontWeight: '700' },
  pendingDescription: { fontSize: 11, lineHeight: 16, marginTop: 4, marginBottom: 8 },
  pendingRow: {
    minHeight: 56,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pendingCopy: { flex: 1 },
  mealSection: { paddingTop: 15 },
  mealHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 8,
  },
  mealTitle: { fontSize: 13, fontWeight: '700' },
  mealCalories: { fontSize: 11 },
  entryRow: {
    minHeight: 58,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
  },
  entryContent: { flex: 1, justifyContent: 'center', minHeight: 56 },
  entryName: { fontSize: 13, fontWeight: '600' },
  entryMeta: { fontSize: 11, marginTop: 3 },
  removeButton: {
    width: 42,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reportLink: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 5,
  },
  reportLinkText: { fontSize: 13, fontWeight: '700' },
});
