import { StyleSheet, Text, View } from 'react-native';

import { SCALE, color, font } from '@/lib/theme';

/** The single better → worse legend used for every layer. */
export function Legend({ better = 'Better', worse = 'Worse', compact }: { better?: string; worse?: string; compact?: boolean }) {
  return (
    <View style={[styles.wrap, compact && styles.compact]} accessibilityLabel={`Legend: blue is ${better}, red is ${worse}`}>
      <Text style={styles.label}>{better}</Text>
      <View style={styles.ramp}>
        {SCALE.map((c) => (
          <View key={c} style={[styles.step, { backgroundColor: c }]} />
        ))}
      </View>
      <Text style={styles.label}>{worse}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  compact: {
    backgroundColor: 'rgba(255,255,255,0.94)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  ramp: { flexDirection: 'row', borderRadius: 4, overflow: 'hidden' },
  step: { width: 18, height: 10 },
  label: { ...font.label, fontSize: 11, color: color.inkSoft, textTransform: 'uppercase' },
});
