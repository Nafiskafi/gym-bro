import { Link, Stack } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/Screen';
import { useAppTheme } from '@/providers/ThemePreferenceProvider';

export default function NotFoundScreen(): React.JSX.Element {
  const { colors } = useAppTheme();

  return (
    <>
      <Stack.Screen options={{ title: 'Not found' }} />
      <Screen>
        <View style={styles.container}>
          <Text style={[styles.title, { color: colors.text }]}>
            This screen isn't here.
          </Text>
          <Link href="/" asChild>
            <Pressable accessibilityRole="button" style={styles.link}>
              <Text style={[styles.linkText, { color: colors.accent }]}>
                Back to Today
              </Text>
            </Pressable>
          </Link>
        </View>
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
  },
  link: {
    marginTop: 15,
    minHeight: 48,
    justifyContent: 'center',
  },
  linkText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
