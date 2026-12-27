import { Stack } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { initializeDatabase } from '@/database/migrate';
import { PendingLookupProcessor } from '@/components/PendingLookupProcessor';
import {
  ThemePreferenceProvider,
  useAppTheme,
} from '@/providers/ThemePreferenceProvider';
import { lightColors } from '@/theme/tokens';

export { ErrorBoundary } from 'expo-router';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout(): React.JSX.Element {
  const [databaseKey, setDatabaseKey] = useState(0);
  const [databaseState, setDatabaseState] = useState<'loading' | 'ready' | 'error'>(
    'loading',
  );
  const [databaseError, setDatabaseError] = useState<Error | null>(null);
  const [startupTimedOut, setStartupTimedOut] = useState(false);

  const handleDatabaseReady = useCallback(() => {
    setDatabaseError(null);
    setStartupTimedOut(false);
    setDatabaseState('ready');
  }, []);

  const handleDatabaseError = useCallback((error: Error) => {
    setDatabaseError(error);
    setDatabaseState('error');
  }, []);

  const retryDatabase = useCallback(() => {
    setDatabaseError(null);
    setStartupTimedOut(false);
    setDatabaseState('loading');
    setDatabaseKey((key) => key + 1);
  }, []);

  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);

  useEffect(() => {
    if (databaseState !== 'loading' || startupTimedOut) return;
    const timeout = setTimeout(() => setStartupTimedOut(true), 15_000);
    return () => clearTimeout(timeout);
  }, [databaseState, databaseKey, startupTimedOut]);

  return (
    <View style={styles.root}>
      <SQLiteProvider
        key={databaseKey}
        databaseName="gym-bro.db"
        onError={handleDatabaseError}
        onInit={initializeDatabase}
      >
        <>
          <ThemePreferenceProvider>
            <RootNavigator />
          </ThemePreferenceProvider>
          <PendingLookupProcessor />
          <DatabaseReadySignal onReady={handleDatabaseReady} />
        </>
      </SQLiteProvider>
      {databaseState !== 'ready' && (
        <StartupScreen
          error={databaseError}
          timedOut={startupTimedOut}
          onRetry={retryDatabase}
        />
      )}
    </View>
  );
}

function DatabaseReadySignal({ onReady }: { onReady: () => void }): null {
  useEffect(() => {
    onReady();
  }, [onReady]);
  return null;
}

function StartupScreen({
  error,
  timedOut,
  onRetry,
}: {
  error: Error | null;
  timedOut: boolean;
  onRetry: () => void;
}): React.JSX.Element {
  const failed = error !== null;
  const showRetry = failed || timedOut;

  return (
    <View style={styles.startup}>
      <View style={styles.startupContent}>
        <Text style={styles.brand}>GYM BRO</Text>
        <Text style={styles.startupTitle}>
          {failed
            ? "Couldn't open your food log"
            : timedOut
              ? 'Startup is taking longer than expected'
              : 'Preparing your food log…'}
        </Text>
        <Text style={styles.startupDescription}>
          {failed
            ? 'Your saved entries are still on this device. Try opening the local database again.'
            : timedOut
              ? 'The app is still opening its local database. You can retry without deleting your data.'
              : 'Opening your saved entries on this device.'}
        </Text>
        {showRetry ? (
          <Pressable
            accessibilityRole="button"
            onPress={onRetry}
            style={styles.retryButton}
          >
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        ) : (
          <ActivityIndicator
            accessibilityLabel="Loading your local food log"
            color={lightColors.accent}
            size="small"
            style={styles.spinner}
          />
        )}
      </View>
    </View>
  );
}

function RootNavigator(): React.JSX.Element {
  const { colors, colorScheme } = useAppTheme();

  return (
    <>
      <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          contentStyle: { backgroundColor: colors.background },
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          headerTitleStyle: { color: colors.text },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="food-entry"
          options={{ headerShown: false, presentation: 'modal' }}
        />
      </Stack>
    </>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: lightColors.background },
  startup: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: lightColors.background,
    padding: 28,
  },
  startupContent: { width: '100%', maxWidth: 360, alignItems: 'center' },
  brand: {
    color: lightColors.accent,
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 2,
  },
  startupTitle: {
    color: lightColors.text,
    fontSize: 20,
    fontWeight: '700',
    marginTop: 24,
    textAlign: 'center',
  },
  startupDescription: {
    color: lightColors.muted,
    fontSize: 14,
    lineHeight: 21,
    marginTop: 8,
    textAlign: 'center',
  },
  spinner: { marginTop: 24 },
  retryButton: {
    minHeight: 48,
    minWidth: 140,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
    paddingHorizontal: 20,
    borderRadius: 12,
    backgroundColor: lightColors.accent,
  },
  retryText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
});
