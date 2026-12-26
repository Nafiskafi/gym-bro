import { Stack } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';

import { initializeDatabase } from '@/database/migrate';
import {
  ThemePreferenceProvider,
  useAppTheme,
} from '@/providers/ThemePreferenceProvider';

export { ErrorBoundary } from 'expo-router';

export default function RootLayout(): React.JSX.Element {
  return (
    <SQLiteProvider databaseName="gym-bro.db" onInit={initializeDatabase}>
      <ThemePreferenceProvider>
        <RootNavigator />
      </ThemePreferenceProvider>
    </SQLiteProvider>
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
