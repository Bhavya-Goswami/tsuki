import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { font, gutter, type Palette } from '../theme';
import { useThemedStyles } from '../store/prefs';

export function ScreenHeader({ title, right }: { title: string; right?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={[styles.wrap, { paddingTop: insets.top + 18 }]}>
      <Text style={styles.title}>{title}</Text>
      {right}
    </View>
  );
}

const makeStyles = (colors: Palette) => ({
  wrap: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingHorizontal: gutter,
    paddingBottom: 14,
  },
  title: {
    fontFamily: font.displayBold,
    fontSize: 27,
    color: colors.text,
    letterSpacing: -0.4,
  },
});