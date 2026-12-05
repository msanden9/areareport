import { StyleSheet, Text, View } from 'react-native';

import { SCALE, color, font } from '@/lib/theme';

/** The single better → worse legend used for every layer, with the layer's unit. */
export function Legend({ unit, compact }: { unit?: string; compact?: boolean }) {
  return (
    <View style={[styles.wrap, compact && styles.compact]} accessibilityLabel={`Legend${unit ? ` for ${unit}` : ''}: blue is better, brick is worse`}>
      <Text style={styles.label}>Better</Text>
      <View style={styles.ramp}>
        {SCALE.map((c) => (
          <View key={c} style={[styles.step, { backgroundColor: c }]} />
        ))}
      </View>
      <Text style={styles.label}>Worse</Text>
      {unit ? <Text style={styles.unit}>{unit}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  compact: {
    backgroundColor: color.paper,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.rule,
  },
  ramp: { flexDirection: 'row', borderRadius: 2, overflow: 'hidden' },
  step: { width: 14, height: 10 },
  label: { ...font.semi, fontSize: 11, color: color.ink, textTransform: 'uppercase', letterSpacing: 0.6 },
  unit: { ...font.mono, fontSize: 11, color: color.muted, marginLeft: 2 },
});
