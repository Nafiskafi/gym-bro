import * as ImagePicker from 'expo-image-picker';
import * as Network from 'expo-network';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import { listPendingFoodLookups } from '@/database/textLookup';
import { deletePhotosExcept } from '@/services/foodPhotos';
import { queuePhoto, runLookupQueue, stopLookupRetries } from '@/services/lookupQueue';

/** Finishes waiting food on app start, on return to the app, and when internet comes back. */
export function PendingLookupProcessor(): null {
  const db = useSQLiteContext();

  useEffect(() => {
    void startUp(db);
    let connected: boolean | undefined;
    const network = Network.addNetworkStateListener((state) => {
      if (state.isConnected && connected === false) void runLookupQueue(db);
      connected = state.isConnected;
    });
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') void runLookupQueue(db);
    });
    return () => {
      network.remove();
      appState.remove();
      stopLookupRetries();
    };
  }, [db]);

  return null;
}

async function startUp(db: SQLiteDatabase): Promise<void> {
  try {
    const waiting = await listPendingFoodLookups(db);
    deletePhotosExcept(new Set(waiting.flatMap(({ photo_file }) => photo_file ?? [])));
    if (Platform.OS === 'android') {
      // Android may close the app while the camera is open; recover that photo.
      const result = await ImagePicker.getPendingResultAsync();
      if (result && 'assets' in result && result.assets?.[0]) {
        await queuePhoto(db, result.assets[0]);
      }
    }
  } catch (error) {
    console.warn('Could not recover food photos', error);
  }
  await runLookupQueue(db);
}
