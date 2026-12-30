import { Pressable, Text, View } from 'react-native';
import type { StreamType } from '../api/playback';
import { font, type Palette } from '../theme';
import { useThemedStyles } from '../store/prefs';
import { haptic } from '../utils/haptics';

const OPTIONS: { value: StreamType; label: string; hint: string }[] = [
  { value: 'sub', label: 'SUB', hint: 'Japanese audio with subtitles' },
  { value: 'dub', label: 'DUB', hint: 'English dubbed audio' },
];

export function LangToggle({
  value,
  onChange,
  compact,
}: {
  value: StreamType;
  onChange: (v: StreamType) => void;
  compact?: boolean;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={[styles.wrap, compact && styles.wrapCompact]}>
      {OPTIONS.map((o) => (
        <Pressable
          key={o.value}
          accessibilityRole="button"
          accessibilityLabel={`Save ${o.hint}`}
          accessibilityState={{ selected: value === o.value }}
          onPress={() => {
            if (value === o.value) return;
            haptic('light');
            onChange(o.value);
          }}
          style={({ pressed }) => [
            styles.seg,
            compact && styles.segCompact,
            value === o.value && styles.segOn,
            pressed && { opacity: 0.75 },
          ]}
        >
          <Text style={[styles.segText, compact && styles.segTextCompact, value === o.value && styles.segTextOn]}>
            {o.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const makeStyles = (colors: Palette) => ({
  wrap: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 2,
    padding: 2.5,
    borderRadius: 999,
    backgroundColor: colors.surfaceHi,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  wrapCompact: {
    padding: 2,
  },
  seg: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
  },
  segCompact: {
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  segOn: {
    backgroundColor: colors.accent,
  },
  segText: {
    fontFamily: font.semi,
    fontSize: 10.5,
    letterSpacing: 0.8,
    color: colors.textFaint,
  },
  segTextCompact: {
    fontSize: 9,
    letterSpacing: 0.6,
  },
  segTextOn: {
    color: colors.onAccent,
  },
});