import { requireOptionalNativeModule } from 'expo';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

const crashReport = requireOptionalNativeModule<{ read(): Promise<string | null> }>(
  'CrashReport',
);

/** Returns a report of recent crashes, or null. It contains no food, photos or keys. */
export async function readCrashReport(): Promise<string | null> {
  const report = await crashReport?.read();
  if (!report) return null;
  const version = Constants.expoConfig?.version ?? '?';
  return `GYM BRO ${version}, Android ${Platform.Version}\n\n${report}`;
}
