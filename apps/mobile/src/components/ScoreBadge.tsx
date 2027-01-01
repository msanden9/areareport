import { StyleSheet, Text, View } from 'react-native';

import { color, font, scoreColor, scoreText } from '@/lib/theme';

/** A score on the shared scale. Loading = paper block with a dot; no score = en dash. */
export function ScoreBadge({ score, size = 44, loading }: { score: number | null | undefined; size?: number; loading?: boolean }) {
  const bg = loading ? color.paper2 : scoreColor(score);
  return (
    <View style={[styles.b, { width: size, height: size, borderRadius: Math.round(size * 0.18), backgroundColor: bg }, score == null && !loading && styles.none]}>
      <Text style={[styles.t, { fontSize: Math.round(size * 0.44), color: loading ? color.faint : scoreText(score) }]}>
        {loading ? '·' : score == null ? '–' : Math.round(score)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  b: { alignItems: 'center', justifyContent: 'center' },
  none: { borderWidth: 1, borderColor: color.rule, borderStyle: 'dashed' },
  t: { ...font.mono, letterSpacing: -0.5 },
});
