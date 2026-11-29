import Slider from '@react-native-community/slider';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { color, font } from '@/lib/theme';

/** "Nearby" in walk minutes, 5–30. Commits on release so layers aren't refetched mid-drag. */
export function RadiusSlider({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [live, setLive] = useState(value);
  useEffect(() => setLive(value), [value]);
  return (
    <View>
      <View style={styles.top}>
        <Text style={styles.label}>Nearby means</Text>
        <Text style={styles.value}>{live} min walk</Text>
      </View>
      <Slider
        minimumValue={5}
        maximumValue={30}
        step={5}
        value={value}
        onValueChange={setLive}
        onSlidingComplete={(v) => onChange(Math.round(v))}
        minimumTrackTintColor={color.ink}
        maximumTrackTintColor={color.rule}
        thumbTintColor={color.brand}
        accessibilityLabel="Walk radius in minutes"
        accessibilityValue={{ min: 5, max: 30, now: live, text: `${live} minute walk` }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  label: { ...font.semi, fontSize: 13, color: color.muted, textTransform: 'uppercase', letterSpacing: 0.6 },
  value: { ...font.mono, fontSize: 15, color: color.ink },
});
