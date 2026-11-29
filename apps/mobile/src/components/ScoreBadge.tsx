import { StyleSheet, Text, View } from 'react-native';

import { color, font, onScale, scoreColor } from '@/lib/theme';

export function ScoreBadge({ score, size = 44, loading }: { score: number | null | undefined; size?: number; loading?: boolean }) {
  const bg = loading ? color.line : scoreColor(score);
  return (
    <View style={[styles.b, { width: size, height: size, borderRadius: size * 0.32, backgroundColor: bg }]}>
      <Text style={[styles.t, { fontSize: size * 0.42, color: loading ? color.inkMute : onScale(bg) }]}>
        {loading ? '·' : score == null ? '–' : Math.round(score)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  b: { alignItems: 'center', justifyContent: 'center' },
  t: { ...font.display, ...font.mono, letterSpacing: -0.5 },
});
