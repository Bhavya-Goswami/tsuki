import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ErrorBoundaryProps } from 'expo-router';
import { font } from '../theme';

/**
 * Last-resort boundary for the whole app. expo-router mounts it *outside* the
 * layout's providers, so it cannot read the theme context — these are the
 * midnight defaults. Anything thrown while rendering a route lands here
 * instead of leaving a blank screen.
 */
const COLORS = {
  bg: '#07070C',
  text: '#F5F5FA',
  dim: '#A6A6B8',
  faint: '#63637A',
  accent: '#DCDCE4',
  onAccent: '#0E0E16',
};

export function AppErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <View style={styles.wrap}>
      <View style={styles.badge}>
        <Ionicons name="moon" size={26} color={COLORS.accent} />
      </View>

      <Text style={styles.title}>Tsuki hit a snag</Text>
      <Text style={styles.body}>
        A screen failed to render. Your library, watch history and downloads are untouched.
      </Text>

      {!!error?.message && (
        <View style={styles.panel}>
          <Text style={styles.panelText} numberOfLines={4}>
            {error.message}
          </Text>
        </View>
      )}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Try again"
        accessibilityHint="Re-renders the screen that failed"
        style={({ pressed }) => [styles.retry, pressed && { opacity: 0.85, transform: [{ scale: 0.97 }] }]}
        onPress={() => void retry()}
      >
        <Ionicons name="refresh" size={15} color={COLORS.onAccent} />
        <Text style={styles.retryText}>Try again</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 10,
    backgroundColor: COLORS.bg,
  },
  badge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#13131D',
    marginBottom: 4,
  },
  title: {
    fontFamily: font.displayBold,
    fontSize: 20,
    color: COLORS.text,
    letterSpacing: -0.2,
  },
  body: {
    fontFamily: font.regular,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.dim,
    textAlign: 'center',
  },
  panel: {
    marginTop: 6,
    maxWidth: '100%',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#13131D',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  panelText: {
    fontFamily: font.medium,
    fontSize: 11.5,
    lineHeight: 16,
    color: COLORS.faint,
    textAlign: 'center',
  },
  retry: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    height: 44,
    paddingHorizontal: 24,
    borderRadius: 999,
    backgroundColor: COLORS.accent,
  },
  retryText: {
    fontFamily: font.semi,
    fontSize: 13.5,
    color: COLORS.onAccent,
  },
});
