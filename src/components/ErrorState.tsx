import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { font, type Palette } from '../theme';
import { usePrefs, useThemedStyles } from '../store/prefs';
import { MoonMark } from './MoonMark';

export function ErrorState({ message, onRetry }: { message?: string; onRetry: () => void }) {
  const { colors } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.wrap}>
      <MoonMark size={44} dim />
      <Text style={styles.title}>Couldn’t reach the vault</Text>
      <Text style={styles.body}>
        {message ?? 'Tsuki fetches AniList directly — check your internet connection and try again.'}
      </Text>
      <Pressable
        accessibilityRole="button"
        style={({ pressed }) => [styles.retry, pressed && { opacity: 0.85, transform: [{ scale: 0.97 }] }]}
        onPress={onRetry}
      >
        <Ionicons name="refresh" size={15} color={colors.onAccent} />
        <Text style={styles.retryText}>Try again</Text>
      </Pressable>
    </View>
  );
}

const makeStyles = (colors: Palette) => ({
  wrap: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingHorizontal: 40,
    gap: 12,
  },
  title: {
    marginTop: 8,
    fontFamily: font.displayBold,
    fontSize: 20,
    color: colors.text,
    letterSpacing: -0.2,
  },
  body: {
    fontFamily: font.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textDim,
    textAlign: 'center' as const,
  },
  retry: {
    marginTop: 10,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 7,
    height: 44,
    paddingHorizontal: 24,
    borderRadius: 999,
    backgroundColor: colors.accent,
  },
  retryText: {
    fontFamily: font.semi,
    fontSize: 13.5,
    color: colors.onAccent,
  },
});