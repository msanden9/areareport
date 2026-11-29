import * as Haptics from 'expo-haptics';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { LayerId } from '@areareport/core';

import { LAYER_META, LAYER_ORDER } from '@/lib/layers';
import { color, font, radius, scoreColor } from '@/lib/theme';

interface Props {
  active: LayerId;
  onChange: (id: LayerId) => void;
  scores?: Partial<Record<LayerId, number | null>>;
}

/** One active layer at a time. Sits in the sheet header, i.e. in thumb reach. */
export function Chips({ active, onChange, scores }: Props) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {LAYER_ORDER.map((id) => {
        const on = id === active;
        const s = scores?.[id];
        return (
          <Pressable
            key={id}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              onChange(id);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${LAYER_META[id].label}${s != null ? `, score ${Math.round(s)}` : ''}`}
            style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && { opacity: 0.8 }]}
          >
            {s !== undefined && <View style={[styles.dot, { backgroundColor: scoreColor(s) }]} />}
            <Text style={[styles.text, on && styles.textOn]}>{LAYER_META[id].label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: 16, gap: 8, paddingVertical: 4 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 16,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: color.card,
    borderWidth: 1.5,
    borderColor: color.line,
  },
  chipOn: { backgroundColor: color.ink, borderColor: color.ink },
  dot: { width: 9, height: 9, borderRadius: 5 },
  text: { ...font.label, fontSize: 15, color: color.ink },
  textOn: { color: '#FFFFFF' },
});
