import { Alert, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { useState } from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import { Moon, Monitor, Sun } from 'lucide-react-native';

import { Screen } from '@/components/Screen';
import { clearFoodHistory, exportFoodHistoryCsv } from '@/database/export';
import { useAppTheme, type ThemePreference } from '@/providers/ThemePreferenceProvider';

const options: {
  value: ThemePreference;
  label: string;
  Icon: typeof Monitor;
}[] = [
  { value: 'system', label: 'System', Icon: Monitor },
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
];

export default function SettingsScreen(): React.JSX.Element {
  const { colors, preference, setPreference, loadError } = useAppTheme();
  const db = useSQLiteContext();
  const [dataBusy, setDataBusy] = useState(false);

  const choosePreference = async (value: ThemePreference) => {
    try {
      await setPreference(value);
    } catch (error) {
      Alert.alert(
        'Could not save appearance',
        error instanceof Error ? error.message : 'Please try again.',
      );
    }
  };

  const exportHistory = async () => {
    if (dataBusy) return;
    setDataBusy(true);
    try {
      const csv = await exportFoodHistoryCsv(db);
      await Share.share({
        title: 'GYM BRO food history CSV',
        message: csv,
      });
    } catch (error) {
      Alert.alert(
        'Could not export history',
        error instanceof Error ? error.message : 'Please try again.',
      );
    } finally {
      setDataBusy(false);
    }
  };

  const confirmClearHistory = () => {
    Alert.alert(
      'Delete food history?',
      'This permanently deletes logged foods, saved meals, and daily reports from this device. Your appearance setting will be kept.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete history',
          style: 'destructive',
          onPress: () => {
            setDataBusy(true);
            void clearFoodHistory(db)
              .then(() =>
                Alert.alert(
                  'History deleted',
                  'Your food history was removed from this device.',
                ),
              )
              .catch((error: unknown) =>
                Alert.alert(
                  'Could not delete history',
                  error instanceof Error ? error.message : 'Please try again.',
                ),
              )
              .finally(() => setDataBusy(false));
          },
        },
      ],
    );
  };

  return (
    <Screen>
      <View style={styles.header}>
        <Text style={[styles.eyebrow, { color: colors.accent }]}>MAKE IT YOURS</Text>
        <Text style={[styles.title, { color: colors.text }]}>Settings</Text>
        <Text style={[styles.subtitle, { color: colors.muted }]}>
          A few thoughtful choices. Nothing you need to configure before getting started.
        </Text>
      </View>

      <Text style={[styles.sectionLabel, { color: colors.muted }]}>APPEARANCE</Text>
      <View
        accessibilityRole="radiogroup"
        style={[styles.optionGroup, { backgroundColor: colors.surface }]}
      >
        {options.map(({ value, label, Icon }) => {
          const selected = preference === value;
          return (
            <Pressable
              key={value}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              accessibilityLabel={`${label} theme`}
              onPress={() => void choosePreference(value)}
              style={[
                styles.themeOption,
                selected && { backgroundColor: colors.accentSoft },
              ]}
            >
              <Icon
                color={selected ? colors.accent : colors.muted}
                size={17}
                strokeWidth={2}
              />
              <Text
                style={[
                  styles.optionText,
                  { color: selected ? colors.accent : colors.text },
                ]}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {loadError ? (
        <Text
          accessibilityRole="alert"
          style={[styles.errorText, { color: colors.accent }]}
        >
          Saved appearance could not be loaded: {loadError}
        </Text>
      ) : null}

      <Text style={[styles.sectionLabel, styles.privacyHeading, { color: colors.muted }]}>
        PRIVACY
      </Text>
      <View style={[styles.privacyCard, { backgroundColor: colors.surface }]}>
        <View style={[styles.privacyMark, { backgroundColor: colors.surfaceSubtle }]}>
          <Text style={[styles.privacyMarkText, { color: colors.accent }]}>G</Text>
        </View>
        <View style={styles.privacyCopy}>
          <Text style={[styles.privacyTitle, { color: colors.text }]}>
            Your food stays on your device
          </Text>
          <Text style={[styles.privacyDescription, { color: colors.muted }]}>
            This milestone has no cloud sync, analytics, or photo uploads.
          </Text>
        </View>
      </View>
      <Text style={[styles.sectionLabel, styles.privacyHeading, { color: colors.muted }]}>
        YOUR DATA
      </Text>
      <Text style={[styles.dataDescription, { color: colors.muted }]}>
        Food history is stored on this device. Nutrition numbers in the starter catalogue
        are estimates and are included with their source labels in the export.
      </Text>
      <Pressable
        accessibilityRole="button"
        disabled={dataBusy}
        onPress={() => void exportHistory()}
        style={[
          styles.dataButton,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Text style={[styles.dataButtonText, { color: colors.accent }]}>
          {dataBusy ? 'Working…' : 'Share food history as CSV'}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        disabled={dataBusy}
        onPress={confirmClearHistory}
        style={[
          styles.dataButton,
          styles.deleteButton,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Text style={[styles.dataButtonText, { color: colors.text }]}>
          Delete food history
        </Text>
      </Pressable>
      <Text style={[styles.versionText, { color: colors.muted }]}>
        GYM BRO · Offline nutrition tracker
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { marginTop: 16, marginBottom: 30 },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.4 },
  title: { fontSize: 30, lineHeight: 38, fontWeight: '700', marginTop: 7 },
  subtitle: { fontSize: 14, lineHeight: 21, marginTop: 3 },
  sectionLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 1.2, marginBottom: 10 },
  optionGroup: { flexDirection: 'row', borderRadius: 16, padding: 5, gap: 4 },
  themeOption: {
    flex: 1,
    minHeight: 45,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: 12,
  },
  optionText: { fontSize: 12, fontWeight: '600' },
  errorText: { fontSize: 12, lineHeight: 17, marginTop: 9 },
  privacyHeading: { marginTop: 32 },
  dataDescription: { fontSize: 12, lineHeight: 18, marginBottom: 10 },
  dataButton: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 13,
    paddingHorizontal: 14,
    justifyContent: 'center',
    marginBottom: 8,
  },
  deleteButton: { marginTop: 2 },
  dataButtonText: { fontSize: 13, fontWeight: '700' },
  privacyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 17,
    padding: 16,
  },
  privacyMark: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  privacyMarkText: { fontSize: 17, fontWeight: '900' },
  privacyCopy: { flex: 1, marginLeft: 12 },
  privacyTitle: { fontSize: 13, fontWeight: '700' },
  privacyDescription: { fontSize: 11, lineHeight: 16, marginTop: 4 },
  versionText: { textAlign: 'center', fontSize: 11, marginTop: 34 },
});
