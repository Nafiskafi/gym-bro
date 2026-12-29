import type { PropsWithChildren } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAppTheme } from '@/providers/ThemePreferenceProvider';

type ScreenProps = PropsWithChildren<{
  scroll?: boolean;
  /** Set on screens without a tab bar, so content stays above the system buttons. */
  modal?: boolean;
}>;

export function Screen({
  children,
  scroll = true,
  modal = false,
}: ScreenProps): React.JSX.Element {
  const { colors } = useAppTheme();

  return (
    <SafeAreaView
      edges={modal ? ['top', 'left', 'right', 'bottom'] : ['top', 'left', 'right']}
      style={[styles.safeArea, { backgroundColor: colors.background }]}
    >
      {scroll ? (
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={styles.content}>{children}</View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 16, paddingBottom: 24 },
});
