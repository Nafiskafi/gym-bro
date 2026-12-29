import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Camera } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text } from 'react-native';

import { getPhotoConsent, setPhotoConsent } from '@/database/textLookup';
import { useAppTheme } from '@/providers/ThemePreferenceProvider';
import { readGoogleAiKey } from '@/services/lookupKey';
import { queuePhoto } from '@/services/lookupQueue';

const pickerOptions: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'] };

export function PhotoButton(): React.JSX.Element {
  const { colors } = useAppTheme();
  const db = useSQLiteContext();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const pick = async (source: 'camera' | 'gallery') => {
    if (busy) return;
    setBusy(true);
    try {
      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          Alert.alert(
            'Camera access is off',
            'Allow camera access to photograph your food, or choose a photo from your gallery.',
            [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Open settings', onPress: () => void Linking.openSettings() },
            ],
          );
          return;
        }
      }
      const result =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync(pickerOptions)
          : await ImagePicker.launchImageLibraryAsync(pickerOptions);
      if (!result.canceled) await queuePhoto(db, result.assets[0]);
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  };

  const chooseSource = () =>
    Alert.alert('Add a food photo', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Gallery', onPress: () => void pick('gallery') },
      { text: 'Camera', onPress: () => void pick('camera') },
    ]);

  const start = async () => {
    try {
      if (!(await readGoogleAiKey())) {
        Alert.alert(
          'Add your Google AI key first',
          'Photo analysis uses your own free Google AI Studio key. Save it once in Settings.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Go to Settings', onPress: () => router.navigate('/settings') },
          ],
        );
        return;
      }
      if (await getPhotoConsent(db)) {
        chooseSource();
        return;
      }
      Alert.alert(
        'Send food photos to Google?',
        'Photos you add are sent to Google to recognise the food. On the free tier Google may use them to improve its products and people may review them. Avoid faces and private details. Each photo is deleted from the app once you save or discard its result.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'I understand',
            onPress: () =>
              void setPhotoConsent(db, true).then(chooseSource).catch(showError),
          },
        ],
      );
    } catch (error) {
      showError(error);
    }
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Take food photo"
      disabled={busy}
      onPress={() => void start()}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: pressed ? colors.accentPressed : colors.accent },
      ]}
    >
      <Camera color={colors.white} size={21} strokeWidth={2.2} />
      <Text style={styles.text}>{busy ? 'Saving photo…' : 'Take Food Photo'}</Text>
    </Pressable>
  );
}

function showError(error: unknown): void {
  Alert.alert(
    'Could not add the photo',
    error instanceof Error ? error.message : 'Please try again.',
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 56,
    borderRadius: 16,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  text: { color: '#FFFFFF', fontSize: 15, fontWeight: '700', flex: 1 },
});
