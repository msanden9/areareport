import Slider from '@react-native-community/slider';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { color, font } from '@/lib/theme';

/** "Nearby" in walk minutes, 5–30. Commits on release so the map isn't refetched mid-drag. */
export function RadiusSlider({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [live, setLive] = useState(value);
  useEffect(() => setLive(value), [value]);
  return (
    <View style={styles.wrap}>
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
        minimumTrackTintColor={color.brand}
        maximumTrackTintColor={color.line}
        thumbTintColor={color.brand}
        accessibilityLabel="Walk radius in minutes"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 16, paddingTop: 4 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  label: { ...font.label, fontSize: 13, color: color.inkSoft },
  value: { ...font.title, fontSize: 15, color: color.ink, ...font.mono },
});
