import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react';
import { useColorScheme } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';

import { darkColors, lightColors, type ThemeColors } from '@/theme/tokens';

export type ThemePreference = 'system' | 'light' | 'dark';

type ThemePreferenceContextValue = {
  preference: ThemePreference;
  colorScheme: 'light' | 'dark';
  colors: ThemeColors;
  loadError: string | null;
  setPreference: (preference: ThemePreference) => Promise<void>;
};

const ThemePreferenceContext = createContext<ThemePreferenceContextValue | null>(null);

export function ThemePreferenceProvider({
  children,
}: PropsWithChildren): React.JSX.Element {
  const db = useSQLiteContext();
  const systemScheme = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>('system');
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void db
      .getFirstAsync<{ value: string }>(
        "SELECT value FROM preferences WHERE key = 'theme'",
      )
      .then((row) => {
        if (
          active &&
          (row?.value === 'system' || row?.value === 'light' || row?.value === 'dark')
        ) {
          setPreferenceState(row.value);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setLoadError(
            error instanceof Error
              ? error.message
              : 'Could not load the saved appearance preference.',
          );
        }
      });

    return () => {
      active = false;
    };
  }, [db]);

  const setPreference = useCallback(
    async (nextPreference: ThemePreference) => {
      await db.runAsync(
        `INSERT INTO preferences (key, value, updated_at)
         VALUES ('theme', ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        nextPreference,
        new Date().toISOString(),
      );
      setPreferenceState(nextPreference);
      setLoadError(null);
    },
    [db],
  );

  const colorScheme =
    preference === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : preference;
  const value = useMemo(
    () => ({
      preference,
      colorScheme,
      colors: colorScheme === 'dark' ? darkColors : lightColors,
      loadError,
      setPreference,
    }),
    [colorScheme, loadError, preference, setPreference],
  );

  return (
    <ThemePreferenceContext.Provider value={value}>
      {children}
    </ThemePreferenceContext.Provider>
  );
}

export function useAppTheme(): ThemePreferenceContextValue {
  const context = useContext(ThemePreferenceContext);
  if (!context) {
    throw new Error('useAppTheme must be used inside ThemePreferenceProvider.');
  }
  return context;
}
