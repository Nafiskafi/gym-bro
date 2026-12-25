import { Link } from 'expo-router';
import { Camera, ChevronRight, CirclePlus, Flame, Sparkles } from 'lucide-react-native';
import { useMemo } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/Screen';
import { SectionTitle } from '@/components/SectionTitle';
import { useAppTheme } from '@/providers/ThemePreferenceProvider';

const macros = [
  { label: 'Protein', value: 0, colorKey: 'protein' },
  { label: 'Carbs', value: 0, colorKey: 'carbohydrate' },
  { label: 'Fat', value: 0, colorKey: 'fat' },
] as const;

export default function TodayScreen(): React.JSX.Element {
  const { colors } = useAppTheme();
  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  }, []);
  const today = new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(new Date());
  const openComingSoon = (feature: 'Photo food logging' | 'Manual food logging') => {
    const milestone = feature === 'Photo food logging' ? 'Milestone 4' : 'Milestone 2';
    Alert.alert(
      `${feature} is coming`,
      `This feature is planned for ${milestone}. No food or photo has been saved or uploaded.`,
    );
  };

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
        <Text style={[styles.date, { color: colors.muted }]}>{today}</Text>
      </View>

      <View style={[styles.calorieCard, { backgroundColor: colors.surface }]}>
        <View style={styles.calorieHeading}>
          <View>
            <Text style={[styles.overline, { color: colors.muted }]}>TODAY'S INTAKE</Text>
            <View style={styles.calorieNumberRow}>
              <Text style={[styles.calorieNumber, { color: colors.text }]}>0</Text>
              <Text style={[styles.calorieUnit, { color: colors.muted }]}>kcal</Text>
            </View>
            <Text style={[styles.calorieCaption, { color: colors.muted }]}>
              logged so far
            </Text>
          </View>
          <View style={[styles.flameBadge, { backgroundColor: colors.accentSoft }]}>
            <Flame color={colors.accent} size={23} strokeWidth={2} />
          </View>
        </View>
        <View
          accessibilityLabel="Macro balance, no foods logged yet"
          accessibilityRole="progressbar"
          style={[styles.macroTrack, { backgroundColor: colors.surfaceSubtle }]}
        >
          <View style={[styles.macroSegment, { backgroundColor: colors.border }]} />
        </View>
        <Text style={[styles.trackCaption, { color: colors.muted }]}>
          Macro balance appears after logging food
        </Text>
      </View>

      <View style={styles.macroRow}>
        {macros.map((macro) => (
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
              {macro.value}
              <Text style={[styles.macroUnit, { color: colors.muted }]}> g</Text>
            </Text>
          </View>
        ))}
      </View>

      <SectionTitle title="Add to your day" />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Take a food photo, planned for a future milestone"
        onPress={() => openComingSoon('Photo food logging')}
        style={({ pressed }) => [
          styles.photoButton,
          { backgroundColor: pressed ? colors.accentPressed : colors.accent },
        ]}
      >
        <Camera color={colors.white} size={21} strokeWidth={2.2} />
        <Text style={styles.photoButtonText}>Take Food Photo</Text>
        <Text style={styles.soonLabel}>COMING SOON</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Enter food manually, planned for a future milestone"
        onPress={() => openComingSoon('Manual food logging')}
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
        <SectionTitle title="Today's food" detail="0 items" />
      </View>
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
          Logging is being built in stages. Your entries will appear here in meal order.
        </Text>
      </View>

      <Link href="/(tabs)/history" asChild>
        <Pressable accessibilityRole="button" style={styles.reportLink}>
          <Text style={[styles.reportLinkText, { color: colors.accent }]}>
            Daily nutrition report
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
  macroTrack: {
    flexDirection: 'row',
    height: 8,
    borderRadius: 6,
    overflow: 'hidden',
    marginTop: 23,
  },
  macroSegment: { flex: 1, opacity: 0.72 },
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
  reportLink: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 5,
  },
  reportLinkText: { fontSize: 13, fontWeight: '700' },
});
