import * as SecureStore from 'expo-secure-store';

const KEY_STORAGE_NAME = 'gym-bro-google-ai-studio-key';

export async function readGoogleAiKey(): Promise<string | null> {
  return SecureStore.getItemAsync(KEY_STORAGE_NAME);
}

export async function saveGoogleAiKey(key: string): Promise<void> {
  const trimmed = key.trim();
  if (!trimmed) throw new Error('Enter a Google AI Studio key.');
  await SecureStore.setItemAsync(KEY_STORAGE_NAME, trimmed);
}

export async function removeGoogleAiKey(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY_STORAGE_NAME);
}
