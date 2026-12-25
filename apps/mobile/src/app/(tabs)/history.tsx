import { CalendarDays, ChevronRight, Clock3 } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/Screen';
import { useAppTheme } from '@/providers/ThemePreferenceProvider';

export default function HistoryScreen(): React.JSX.Element {
  const { colors } = useAppTheme();

  return (
    <Screen>
      <View style={styles.header}>
        <Text style={[styles.eyebrow, { color: colors.accent }]}>YOUR JOURNEY</Text>
        <Text style={[styles.title, { color: colors.text }]}>History</Text>
        <Text style={[styles.subtitle, { color: colors.muted }]}>
          Daily nutrition reports, all in one place.
        </Text>
      </View>
      <View
        style={[
          styles.reportCard,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={[styles.iconWell, { backgroundColor: colors.accentSoft }]}>
          <CalendarDays color={colors.accent} size={22} strokeWidth={1.9} />
        </View>
        <Text style={[styles.emptyTitle, { color: colors.text }]}>
          Your reports will appear here
        </Text>
        <Text style={[styles.emptyBody, { color: colors.muted }]}>
          Once food logging and daily reports are available, you can revisit any day and
          explore its nutrition breakdown.
        </Text>
      </View>
      <View style={[styles.note, { backgroundColor: colors.surfaceSubtle }]}>
        <Clock3 color={colors.muted} size={17} />
        <Text style={[styles.noteText, { color: colors.muted }]}>
          Reports are planned for a future milestone and will be calculated from saved
          food entries.
        </Text>
        <ChevronRight color={colors.muted} size={16} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { marginTop: 16, marginBottom: 28 },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.4 },
  title: { fontSize: 30, lineHeight: 38, fontWeight: '700', marginTop: 7 },
  subtitle: { fontSize: 14, lineHeight: 20, marginTop: 3 },
  reportCard: {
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
  note: {
    minHeight: 62,
    borderRadius: 15,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 14,
  },
  noteText: { flex: 1, fontSize: 11, lineHeight: 16 },
});
