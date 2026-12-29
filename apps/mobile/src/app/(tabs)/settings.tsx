import {
  Alert,
  Linking,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Moon, Monitor, Sun } from 'lucide-react-native';

import { Screen } from '@/components/Screen';
import { clearFoodHistory, exportFoodHistoryCsv } from '@/database/export';
import {
  getOnlineLookupSettings,
  getPhotoConsent,
  setOnlineLookupSettings,
  setPhotoConsent,
} from '@/database/textLookup';
import { useAppTheme, type ThemePreference } from '@/providers/ThemePreferenceProvider';
import { readCrashReport } from '@/services/crashReport';
import { deletePhotosExcept } from '@/services/foodPhotos';
import {
  readGoogleAiKey,
  removeGoogleAiKey,
  saveGoogleAiKey,
} from '@/services/lookupKey';
import { runLookupQueue } from '@/services/lookupQueue';
import { testTextLookupKey } from '@/services/textLookup';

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
  const [lookupKey, setLookupKey] = useState('');
  const [hasLookupKey, setHasLookupKey] = useState(false);
  const [lookupEnabled, setLookupEnabled] = useState(false);
  const [lookupConsented, setLookupConsented] = useState(false);
  const [photoConsented, setPhotoConsented] = useState(false);
  const [crashReport, setCrashReport] = useState<string | null>(null);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupStatus, setLookupStatus] = useState('');

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void readCrashReport()
        .then((report) => {
          if (active) setCrashReport(report);
        })
        .catch(() => undefined);
      void Promise.all([
        getOnlineLookupSettings(db),
        readGoogleAiKey(),
        getPhotoConsent(db),
      ])
        .then(([settings, key, photos]) => {
          if (!active) return;
          setLookupEnabled(settings.enabled);
          setLookupConsented(settings.consented);
          setHasLookupKey(Boolean(key));
          setPhotoConsented(photos);
        })
        .catch((error: unknown) =>
          Alert.alert(
            'Could not load online lookup settings',
            error instanceof Error ? error.message : 'Please try again.',
          ),
        );
      return () => {
        active = false;
      };
    }, [db]),
  );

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
      'This permanently deletes logged foods, your own foods, and waiting photos from this device. Your settings will be kept.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete history',
          style: 'destructive',
          onPress: () => {
            setDataBusy(true);
            void clearFoodHistory(db)
              .then(() => {
                deletePhotosExcept(new Set());
                Alert.alert(
                  'History deleted',
                  'Your food history was removed from this device.',
                );
              })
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

  const saveLookupKey = async () => {
    if (lookupBusy) return;
    setLookupBusy(true);
    try {
      await saveGoogleAiKey(lookupKey);
      setLookupKey('');
      setHasLookupKey(true);
      setLookupStatus('Key stored securely on this device.');
      void runLookupQueue(db);
    } catch (error) {
      Alert.alert(
        'Could not save key',
        error instanceof Error ? error.message : 'Please try again.',
      );
    } finally {
      setLookupBusy(false);
    }
  };

  const testLookupKey = async () => {
    if (lookupBusy) return;
    setLookupBusy(true);
    try {
      const key = lookupKey.trim() || (await readGoogleAiKey());
      if (!key) throw new Error('Enter or save a Google AI Studio key first.');
      await testTextLookupKey(key);
      setLookupStatus('Google AI key works for this model.');
    } catch (error) {
      Alert.alert(
        'Could not test key',
        error instanceof Error ? error.message : 'Please try again.',
      );
    } finally {
      setLookupBusy(false);
    }
  };

  const enableLookup = () => {
    if (!hasLookupKey) {
      Alert.alert(
        'Add your key first',
        'Save a Google AI Studio key to enable online lookup.',
      );
      return;
    }
    const enable = () => {
      void setOnlineLookupSettings(db, true, true)
        .then(() => {
          setLookupConsented(true);
          setLookupEnabled(true);
          void runLookupQueue(db);
        })
        .catch((error: unknown) =>
          Alert.alert(
            'Could not enable lookup',
            error instanceof Error ? error.message : 'Please try again.',
          ),
        );
    };
    if (lookupConsented) {
      enable();
      return;
    }
    Alert.alert(
      'Enable online food lookup?',
      'Food names you type that the app doesn’t know are sent to Google. On the free tier Google may use them to improve its products and people may review them. This does not include photos.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'I understand, enable', onPress: enable },
      ],
    );
  };

  const disableLookup = async () => {
    try {
      await setOnlineLookupSettings(db, false, lookupConsented);
      setLookupEnabled(false);
    } catch (error) {
      Alert.alert(
        'Could not disable lookup',
        error instanceof Error ? error.message : 'Please try again.',
      );
    }
  };

  const disablePhotos = async () => {
    try {
      await setPhotoConsent(db, false);
      setPhotoConsented(false);
    } catch (error) {
      Alert.alert(
        'Could not turn off photo analysis',
        error instanceof Error ? error.message : 'Please try again.',
      );
    }
  };

  const deleteLookupKey = async () => {
    if (lookupBusy) return;
    setLookupBusy(true);
    try {
      await removeGoogleAiKey();
      await setOnlineLookupSettings(db, false, lookupConsented);
      setLookupEnabled(false);
      setHasLookupKey(false);
      setLookupKey('');
      setLookupStatus('Saved key removed.');
    } catch (error) {
      Alert.alert(
        'Could not remove key',
        error instanceof Error ? error.message : 'Please try again.',
      );
    } finally {
      setLookupBusy(false);
    }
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
        GOOGLE AI (OPTIONAL)
      </Text>
      <Text style={[styles.dataDescription, { color: colors.muted }]}>
        Food photos and typed foods the app does not know need your own Google AI Studio
        key. Each is sent only after you allow it. Everything else works offline.
      </Text>
      <TextInput
        accessibilityLabel="Google AI Studio key"
        autoCapitalize="none"
        autoCorrect={false}
        onChangeText={setLookupKey}
        placeholder={
          hasLookupKey ? 'Key saved securely' : 'Paste your Google AI Studio key'
        }
        placeholderTextColor={colors.muted}
        secureTextEntry
        style={[
          styles.keyInput,
          {
            color: colors.text,
            backgroundColor: colors.surface,
            borderColor: colors.border,
          },
        ]}
        value={lookupKey}
      />
      <View style={styles.lookupActions}>
        <Pressable
          accessibilityRole="button"
          disabled={lookupBusy || !lookupKey.trim()}
          onPress={() => void saveLookupKey()}
          style={[styles.lookupAction, { backgroundColor: colors.accent }]}
        >
          <Text style={styles.lookupActionText}>Save key</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={lookupBusy || (!lookupKey.trim() && !hasLookupKey)}
          onPress={() => void testLookupKey()}
          style={[
            styles.lookupAction,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.lookupActionText, { color: colors.accent }]}>Test</Text>
        </Pressable>
      </View>
      <Pressable
        accessibilityRole="link"
        onPress={() => void Linking.openURL('https://aistudio.google.com/apikey')}
        style={styles.keyLink}
      >
        <Text style={[styles.keyLinkText, { color: colors.accent }]}>
          Get a free key from Google AI Studio
        </Text>
      </Pressable>
      {hasLookupKey ? (
        <Pressable
          accessibilityRole="button"
          disabled={lookupBusy}
          onPress={() => void deleteLookupKey()}
          style={[
            styles.dataButton,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.dataButtonText, { color: colors.text }]}>
            Remove saved key
          </Text>
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        disabled={lookupBusy}
        onPress={lookupEnabled ? () => void disableLookup() : enableLookup}
        style={[
          styles.dataButton,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Text style={[styles.dataButtonText, { color: colors.accent }]}>
          {lookupEnabled ? 'Turn off typed food lookup' : 'Turn on typed food lookup'}
        </Text>
      </Pressable>
      {photoConsented ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => void disablePhotos()}
          style={[
            styles.dataButton,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.dataButtonText, { color: colors.accent }]}>
            Turn off photo analysis
          </Text>
        </Pressable>
      ) : null}
      {lookupStatus ? (
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.lookupStatus, { color: colors.muted }]}
        >
          {lookupStatus}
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
            Your food log stays on your device
          </Text>
          <Text style={[styles.privacyDescription, { color: colors.muted }]}>
            Only food photos you add and unknown foods you type are sent to Google, and
            only after you allow each one. A photo is deleted from the app once you save
            or discard its result.
          </Text>
        </View>
      </View>
      <Text style={[styles.sectionLabel, styles.privacyHeading, { color: colors.muted }]}>
        YOUR DATA
      </Text>
      <Text style={[styles.dataDescription, { color: colors.muted }]}>
        Food history is stored on this device. Nutrition values are estimates and are
        included with their source labels in the export.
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
      {crashReport ? (
        <Pressable
          accessibilityRole="button"
          onPress={() =>
            void Share.share({ message: crashReport }).catch(() => undefined)
          }
          style={[
            styles.dataButton,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.dataButtonText, { color: colors.accent }]}>
            Share crash report
          </Text>
        </Pressable>
      ) : null}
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
  keyInput: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 13,
    paddingHorizontal: 13,
    fontSize: 13,
  },
  lookupActions: { flexDirection: 'row', gap: 8, marginTop: 8 },
  lookupAction: {
    minHeight: 44,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  lookupActionText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  keyLink: { minHeight: 42, justifyContent: 'center' },
  keyLinkText: { fontSize: 12, fontWeight: '700' },
  lookupStatus: { fontSize: 11, marginTop: -4, marginBottom: 10 },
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
