import { useSQLiteContext } from 'expo-sqlite';
import { useEffect } from 'react';
import { Alert } from 'react-native';

import {
  getCachedFoodDescription,
  listPendingFoodLookups,
  cacheUnderstoodDescription,
  getOnlineLookupSettings,
} from '@/database/textLookup';
import { allFoods } from '@/nutrition/catalog';
import { readGoogleAiKey } from '@/services/lookupKey';
import { geminiTextUnderstandingProvider, TextLookupError } from '@/services/textLookup';

export function PendingLookupProcessor(): null {
  const db = useSQLiteContext();

  useEffect(() => {
    let active = true;
    const process = async () => {
      const settings = await getOnlineLookupSettings(db);
      if (!settings.enabled || !settings.consented) return;
      const apiKey = await readGoogleAiKey();
      if (!apiKey) return;
      const pending = await listPendingFoodLookups(db);
      for (const lookup of pending) {
        if (!active) return;
        if (lookup.status === 'ready') continue;
        try {
          const cached = await getCachedFoodDescription(db, lookup.description);
          const items =
            cached ??
            (await geminiTextUnderstandingProvider.understand(
              lookup.description,
              allFoods,
              apiKey,
            ));
          await cacheUnderstoodDescription(db, lookup.description, items, lookup.id);
        } catch (error) {
          if (!(error instanceof TextLookupError)) throw error;
        }
      }
    };
    void process().catch((error: unknown) =>
      Alert.alert(
        'Could not retry pending food',
        error instanceof Error ? error.message : 'Please try again.',
      ),
    );
    return () => {
      active = false;
    };
  }, [db]);

  return null;
}
