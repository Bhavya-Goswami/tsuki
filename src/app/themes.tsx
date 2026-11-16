import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ACCENTS, THEMES, font, gutter, isValidHex, luminance, normalizeHex, rgba, type Palette } from '../theme';
import { accentHexOf, usePrefs, useThemedStyles } from '../store/prefs';
import { haptic } from '../utils/haptics';
import { GlassButton } from '../components/GlassButton';
import { Toggle } from '../components/Toggle';

const PREVIEW_TABS = [
  { icon: 'home', label: 'Home' },
  { icon: 'search', label: 'Search' },
  { icon: 'bookmark', label: 'My List' },
  { icon: 'download', label: 'Saved' },
  { icon: 'settings', label: 'Settings' },
] as const;

function LivePreview() {
  const { colors, prefs } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const covers: [string, string][] = [
    [colors.accent, colors.violet],
    [colors.info, colors.success],
    [colors.gold, colors.danger],
  ];
  return (
    <View style={styles.preview}>
      <View style={styles.previewHero}>
        <LinearGradient
          colors={[rgba(colors.accent, 0.85), rgba(colors.violet, 0.55), rgba(colors.info, 0.3)]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <LinearGradient
          colors={['transparent', `rgba(${colors.bgRgb},0.55)`, `rgba(${colors.bgRgb},0.94)`]}
          locations={[0.2, 0.62, 1]}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.previewTopRow}>
          <View style={styles.previewKicker}>
            <Text style={styles.previewKickerText}>NOW AIRING</Text>
          </View>
          <View style={styles.previewDashes}>
            {[0, 1, 2].map((i) => (
              <View key={i} style={[styles.previewDash, i === 0 && { backgroundColor: colors.accent }]} />
            ))}
          </View>
        </View>
        <View style={styles.previewHeroBody}>
          <Text style={styles.previewTitle}>Moonlight Reverie</Text>
          <Text style={styles.previewMeta}>TV · 24 min · ★ 8.7 · Fantasy</Text>
          <View style={styles.previewBtns}>
            <View style={styles.previewCta}>
              <Ionicons name="play" size={9} color={colors.ctaText} />
              <Text style={styles.previewCtaText}>Watch</Text>
            </View>
            <View style={styles.previewGhost}>
              <Ionicons name="add" size={10} color={colors.heroText} />
              <Text style={styles.previewGhostText}>My List</Text>
            </View>
          </View>
        </View>
      </View>

      <View style={styles.previewCards}>
        {covers.map(([a, b], i) => (
          <View key={i} style={styles.previewCard}>
            <View style={styles.previewCover}>
              <LinearGradient colors={[rgba(a, 0.8), rgba(b, 0.5)]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
              <View style={styles.previewScore}>
                <Text style={styles.previewScoreText}>8.{4 + i}</Text>
              </View>
            </View>
            <View style={styles.previewLine} />
            <View style={[styles.previewLine, styles.previewLineShort]} />
          </View>
        ))}
      </View>

      <View style={styles.previewTabBar}>
        {PREVIEW_TABS.map((t, i) => (
          <View key={t.label} style={styles.previewTabSlot}>
            <View style={[styles.previewTab, i === 0 && { backgroundColor: colors.accentSoft }]}>
              <Ionicons name={t.icon} size={14} color={i === 0 ? colors.accentHi : colors.textFaint} />
              {prefs.tabLabels && (
                <Text style={[styles.previewTabText, i === 0 && { color: colors.accentHi }]}>{t.label}</Text>
              )}
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

export default function ThemeStudio() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, prefs, set } = usePrefs();
  const styles = useThemedStyles(makeStyles);
  const [hexInput, setHexInput] = useState(prefs.customAccent);
  const [hexTouched, setHexTouched] = useState(false);
  const hexValid = isValidHex(hexInput);
  const activeAccent = accentHexOf(prefs);

  const applyCustom = () => {
    if (!hexValid) {
      setHexTouched(true);
      return;
    }
    const hex = normalizeHex(hexInput);
    haptic('light');
    setHexInput(hex);
    setHexTouched(false);
    set('customAccent', hex);
    set('accent', 'custom');
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <GlassButton icon="chevron-back" label="Go back" size={38} onPress={() => router.back()} />
        <View style={styles.headerText}>
          <Text style={styles.title}>Theme Studio</Text>
          <Text style={styles.subtitle}>Make Tsuki look like yours</Text>
        </View>
        <View style={styles.liveChip}>
          <View style={[styles.liveDot, { backgroundColor: colors.accent }]} />
          <Text style={styles.liveText}>Live</Text>
        </View>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <LivePreview />

        <Text style={styles.sectionLabel}>Theme</Text>
        <View style={styles.themeGrid}>
          {THEMES.map((t) => {
            const active = prefs.theme === t.id;
            return (
              <Pressable
                key={t.id}
                accessibilityRole="button"
                accessibilityLabel={`${t.label} theme`}
                accessibilityState={{ selected: active }}
                onPress={() => {
                  haptic('select');
                  set('theme', t.id);
                }}
                style={({ pressed }) => [styles.themeCard, active && styles.themeCardActive, pressed && { opacity: 0.85 }]}
              >
                <View style={styles.swatchRow}>
                  {t.swatch.map((c, i) => (
                    <View key={i} style={[styles.swatch, { backgroundColor: c }]} />
                  ))}
                </View>
                <Text style={styles.themeLabel}>{t.label}</Text>
                <Text style={styles.themeTagline} numberOfLines={2}>{t.tagline}</Text>
                {active && (
                  <View style={styles.themeCheck}>
                    <Ionicons name="checkmark" size={11} color={colors.onAccent} />
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>

        <View style={styles.monoCard}>
          <View style={styles.monoIcon}>
            <Ionicons name="contrast-outline" size={16} color={colors.violet} />
          </View>
          <View style={styles.monoText}>
            <Text style={styles.rowLabel}>Monochrome</Text>
            <Text style={styles.rowSub}>Strip every hue to elegant grayscale</Text>
          </View>
          <Toggle
            label="Monochrome mode"
            value={prefs.monochrome}
            onChange={(v) => {
              haptic('select');
              set('monochrome', v);
            }}
          />
        </View>

        <Text style={styles.sectionLabel}>Accent color</Text>
        {prefs.monochrome && (
          <View style={styles.monoHint}>
            <Ionicons name="information-circle-outline" size={13} color={colors.info} />
            <Text style={styles.monoHintText}>Accents are muted while monochrome is on — your pick is kept for later.</Text>
          </View>
        )}
        <View style={[styles.accentGrid, prefs.monochrome && { opacity: 0.45 }]}>
          {ACCENTS.map((a) => {
            const active = prefs.accent === a.id;
            return (
              <Pressable
                key={a.id}
                accessibilityRole="button"
                accessibilityLabel={`${a.label} accent`}
                accessibilityState={{ selected: active }}
                onPress={() => {
                  haptic('select');
                  set('accent', a.id);
                }}
                style={({ pressed }) => [styles.accentSlot, pressed && { opacity: 0.8 }]}
              >
                <View style={[styles.accentRing, active && { borderColor: colors.text }]}>
                  <View style={[styles.accentDot, { backgroundColor: a.hex }]}>
                    {active && (
                      <Ionicons name="checkmark" size={15} color={luminance(a.hex) > 0.62 ? '#0A0A10' : '#FFFFFF'} />
                    )}
                  </View>
                </View>
                <Text style={[styles.accentLabel, active && { color: colors.text }]}>{a.label}</Text>
              </Pressable>
            );
          })}
        </View>

        <View style={[styles.customCard, prefs.accent === 'custom' && styles.customCardActive]}>
          <View style={styles.customHead}>
            <Text style={styles.rowLabel}>Custom accent</Text>
            {prefs.accent === 'custom' && (
              <View style={styles.customActiveChip}>
                <Text style={styles.customActiveText}>ACTIVE</Text>
              </View>
            )}
          </View>
          <Text style={styles.rowSub}>Type any hex color — it becomes your accent everywhere.</Text>
          <View style={styles.customRow}>
            <View style={[styles.customPreview, { backgroundColor: hexValid ? normalizeHex(hexInput) : colors.surfaceHi }]}>
              {!hexValid && <Ionicons name="color-palette-outline" size={14} color={colors.textFaint} />}
            </View>
            <TextInput
              accessibilityLabel="Custom accent hex code"
              style={styles.hexInput}
              value={hexInput}
              onChangeText={(v) => {
                setHexInput(v);
                setHexTouched(false);
              }}
              onSubmitEditing={applyCustom}
              placeholder="#FF4D6D"
              placeholderTextColor={colors.textFaint}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={7}
              returnKeyType="done"
              selectionColor={colors.accent}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Apply custom accent"
              onPress={applyCustom}
              style={({ pressed }) => [styles.applyBtn, pressed && { opacity: 0.85 }]}
            >
              <Text style={styles.applyText}>Apply</Text>
            </Pressable>
          </View>
          {hexTouched && !hexValid && (
            <Text style={styles.hexError}>Not a valid hex color — try something like #5CA8FF.</Text>
          )}
          {prefs.accent === 'custom' && (
            <Text style={styles.customNow}>Currently using {activeAccent}</Text>
          )}
        </View>

        <Text style={styles.footNote}>
          Changes apply instantly across the whole app. The player keeps its dark chrome so video always looks right.
        </Text>
      </ScrollView>
    </View>
  );
}

const makeStyles = (colors: Palette) => ({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  header: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 14,
    paddingHorizontal: gutter,
    paddingBottom: 14,
  },
  headerText: {
    flex: 1,
  },
  title: {
    fontFamily: font.displayBold,
    fontSize: 24,
    color: colors.text,
    letterSpacing: -0.4,
  },
  subtitle: {
    marginTop: 2,
    fontFamily: font.regular,
    fontSize: 12,
    color: colors.textDim,
  },
  liveChip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    paddingHorizontal: 11,
    height: 28,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  liveText: {
    fontFamily: font.semi,
    fontSize: 10,
    letterSpacing: 0.8,
    textTransform: 'uppercase' as const,
    color: colors.textDim,
  },
  content: {
    paddingHorizontal: gutter,
    gap: 14,
    paddingBottom: 60,
  },
  preview: {
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.hairlineHi,
    backgroundColor: colors.bg,
    overflow: 'hidden' as const,
    boxShadow: `0px 14px 34px ${colors.shadow}`,
  },
  previewHero: {
    height: 172,
    justifyContent: 'space-between' as const,
    padding: 13,
  },
  previewTopRow: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
  },
  previewKicker: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: colors.heroChipBg,
    borderWidth: 1,
    borderColor: colors.heroChipBorder,
  },
  previewKickerText: {
    fontFamily: font.semi,
    fontSize: 7.5,
    letterSpacing: 1.1,
    color: colors.heroText,
  },
  previewDashes: {
    flexDirection: 'row' as const,
    gap: 4,
  },
  previewDash: {
    width: 14,
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.heroDash,
  },
  previewHeroBody: {
    gap: 5,
  },
  previewTitle: {
    fontFamily: font.displayBold,
    fontSize: 18,
    letterSpacing: -0.3,
    color: colors.heroText,
  },
  previewMeta: {
    fontFamily: font.medium,
    fontSize: 9,
    letterSpacing: 0.3,
    color: colors.heroTextDim,
  },
  previewBtns: {
    flexDirection: 'row' as const,
    gap: 7,
    marginTop: 4,
  },
  previewCta: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    paddingHorizontal: 13,
    height: 27,
    borderRadius: 999,
    backgroundColor: colors.ctaBg,
  },
  previewCtaText: {
    fontFamily: font.semi,
    fontSize: 10,
    color: colors.ctaText,
  },
  previewGhost: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    paddingHorizontal: 11,
    height: 27,
    borderRadius: 999,
    backgroundColor: colors.heroChipBg,
    borderWidth: 1,
    borderColor: colors.heroChipBorder,
  },
  previewGhostText: {
    fontFamily: font.semi,
    fontSize: 10,
    color: colors.heroText,
  },
  previewCards: {
    flexDirection: 'row' as const,
    gap: 10,
    paddingHorizontal: 13,
    paddingTop: 13,
  },
  previewCard: {
    flex: 1,
    gap: 5,
  },
  previewCover: {
    height: 88,
    borderRadius: 10,
    overflow: 'hidden' as const,
    backgroundColor: colors.surface,
  },
  previewScore: {
    position: 'absolute' as const,
    bottom: 5,
    left: 5,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(5,5,10,0.6)',
  },
  previewScoreText: {
    fontFamily: font.semi,
    fontSize: 8,
    color: colors.white,
  },
  previewLine: {
    height: 7,
    width: '75%',
    borderRadius: 4,
    backgroundColor: colors.surfaceHi,
    marginTop: 2,
  },
  previewLineShort: {
    height: 5,
    width: '45%',
    marginTop: 0,
  },
  previewTabBar: {
    flexDirection: 'row' as const,
    marginHorizontal: 13,
    marginTop: 13,
    marginBottom: 13,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.hairline,
    alignItems: 'center' as const,
    paddingHorizontal: 6,
  },
  previewTabSlot: {
    flex: 1,
    alignItems: 'center' as const,
  },
  previewTab: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    paddingHorizontal: 9,
    height: 30,
    borderRadius: 999,
  },
  previewTabText: {
    fontFamily: font.semi,
    fontSize: 7.5,
    color: colors.textFaint,
  },
  sectionLabel: {
    marginTop: 8,
    fontFamily: font.semi,
    fontSize: 10,
    letterSpacing: 1.6,
    textTransform: 'uppercase' as const,
    color: colors.textFaint,
  },
  themeGrid: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: 10,
  },
  themeCard: {
    flexGrow: 1,
    flexBasis: '47%',
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: 13,
    gap: 6,
  },
  themeCardActive: {
    borderColor: colors.accentBorder,
    backgroundColor: colors.accentSoft,
  },
  swatchRow: {
    flexDirection: 'row' as const,
    gap: 5,
    marginBottom: 3,
  },
  swatch: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: colors.hairlineHi,
  },
  themeLabel: {
    fontFamily: font.semi,
    fontSize: 13.5,
    color: colors.text,
  },
  themeTagline: {
    fontFamily: font.regular,
    fontSize: 10,
    lineHeight: 14,
    color: colors.textFaint,
  },
  themeCheck: {
    position: 'absolute' as const,
    top: 11,
    right: 11,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.accent,
  },
  monoCard: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: 14,
  },
  monoIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.violetSoft,
  },
  monoText: {
    flex: 1,
    gap: 2,
  },
  rowLabel: {
    fontFamily: font.semi,
    fontSize: 13.5,
    color: colors.text,
  },
  rowSub: {
    fontFamily: font.regular,
    fontSize: 10.5,
    lineHeight: 15,
    color: colors.textFaint,
  },
  monoHint: {
    flexDirection: 'row' as const,
    gap: 8,
    alignItems: 'center' as const,
    backgroundColor: colors.infoSoft,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: colors.infoBorder,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  monoHintText: {
    flex: 1,
    fontFamily: font.regular,
    fontSize: 10.5,
    lineHeight: 15,
    color: colors.textDim,
  },
  accentGrid: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    rowGap: 13,
  },
  accentSlot: {
    width: '20%',
    alignItems: 'center' as const,
    gap: 6,
  },
  accentRing: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  accentDot: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  accentLabel: {
    fontFamily: font.medium,
    fontSize: 9,
    color: colors.textFaint,
  },
  customCard: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: 14,
    gap: 9,
  },
  customCardActive: {
    borderColor: colors.accentBorder,
  },
  customHead: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
  },
  customActiveChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: colors.accentSoft,
  },
  customActiveText: {
    fontFamily: font.semi,
    fontSize: 8,
    letterSpacing: 1,
    color: colors.accentHi,
  },
  customRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 9,
  },
  customPreview: {
    width: 42,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.hairlineHi,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  hexInput: {
    flex: 1,
    minWidth: 0,
    height: 42,
    borderRadius: 12,
    backgroundColor: colors.surfaceHi,
    borderWidth: 1,
    borderColor: colors.hairline,
    paddingHorizontal: 12,
    fontFamily: font.medium,
    fontSize: 13,
    letterSpacing: 1,
    color: colors.text,
  },
  applyBtn: {
    height: 42,
    paddingHorizontal: 17,
    borderRadius: 12,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.ctaBg,
  },
  applyText: {
    fontFamily: font.semi,
    fontSize: 12,
    color: colors.ctaText,
  },
  hexError: {
    fontFamily: font.medium,
    fontSize: 10.5,
    color: colors.danger,
  },
  customNow: {
    fontFamily: font.medium,
    fontSize: 10.5,
    color: colors.accentHi,
    letterSpacing: 0.4,
  },
  footNote: {
    marginTop: 6,
    textAlign: 'center' as const,
    fontFamily: font.regular,
    fontSize: 11,
    lineHeight: 16.5,
    color: colors.textFaint,
    paddingHorizontal: 12,
  },
});