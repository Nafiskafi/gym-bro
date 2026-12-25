import { StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '@/providers/ThemePreferenceProvider';

type SectionTitleProps = {
  title: string;
  detail?: string;
};

export function SectionTitle({ title, detail }: SectionTitleProps): React.JSX.Element {
  const { colors } = useAppTheme();

  return (
    <View style={styles.row}>
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      {detail ? (
        <Text style={[styles.detail, { color: colors.muted }]}>{detail}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: 28,
    marginBottom: 12,
  },
  title: { fontSize: 16, fontWeight: '700', letterSpacing: 0.1 },
  detail: { fontSize: 12 },
});
