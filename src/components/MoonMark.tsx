import { useId } from 'react';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { usePrefs } from '../store/prefs';

export function MoonMark({ size = 22, dim = false }: { size?: number; dim?: boolean }) {
  const id = useId().replace(/:/g, '');
  const { colors } = usePrefs();
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={dim ? colors.textFaint : colors.accentHi} />
          <Stop offset="1" stopColor={dim ? colors.textFaint : colors.accent} />
        </LinearGradient>
      </Defs>
      <Path
        d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z"
        fill={`url(#${id})`}
      />
    </Svg>
  );
}