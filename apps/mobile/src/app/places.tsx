// Saved places with one starred primary place. On first run this is the skippable prompt.
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AddressSearch } from '@/components/AddressSearch';
import { Button } from '@/components/Button';
import type { GeocodeHit } from '@/lib/extract';
import { removePlace, savePlace, setPrimary, updateSettings, useStore } from '@/lib/store';
import { color, font, radius } from '@/lib/theme';

export default function Places() {
  const { firstRun } = useLocalSearchParams<{ firstRun?: string }>();
  const places = useStore((s) => s.places);
  const [hit, setHit] = useState<GeocodeHit | null>(null);
  const [label, setLabel] = useState('');
  const [formKey, setFormKey] = useState(0);

  const add = () => {
    if (!hit) return;
    savePlace({ label: label.trim() || (places.length ? 'Place' : 'Work'), address: hit.label, lat: hit.lat, lng: hit.lng });
    setHit(null);
    setLabel('');
    setFormKey((k) => k + 1);
    if (firstRun) router.back();
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      {firstRun ? (
        <>
          <Text style={styles.big}>Where do you go most days?</Text>
          <Text style={styles.small}>
            Add work or school as your primary place. Commute bands and the commute score are measured from it. You can add more later.
          </Text>
        </>
      ) : (
        <Text style={styles.small}>The starred place sets the commute score and the map bands. Every place shows its time in Commute.</Text>
      )}

      {places.map((p) => (
        <View key={p.id} style={styles.row}>
          <Pressable
            onPress={() => setPrimary(p.id)}
            accessibilityRole="button"
            accessibilityLabel={p.primary ? `${p.label} is the primary place` : `Make ${p.label} the primary place`}
            hitSlop={8}
          >
            <Text style={[styles.star, p.primary && { color: color.brand }]}>{p.primary ? '★' : '☆'}</Text>
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>{p.label}</Text>
            <Text style={styles.small} numberOfLines={1}>
              {p.address}
            </Text>
          </View>
          <Pressable onPress={() => removePlace(p.id)} hitSlop={8} accessibilityLabel={`Remove ${p.label}`}>
            <Text style={styles.remove}>Remove</Text>
          </Pressable>
        </View>
      ))}

      <View style={styles.card} key={formKey}>
        <Text style={styles.label}>{places.length ? 'Add a place' : 'Primary place'}</Text>
        <TextInput
          value={label}
          onChangeText={setLabel}
          placeholder={places.length ? 'Label, e.g. Gym' : 'Label, e.g. Work or Northeastern'}
          placeholderTextColor={color.inkMute}
          style={styles.input}
        />
        <AddressSearch onPick={setHit} placeholder="Address" />
        <Button label={hit ? `Save ${label.trim() || 'place'}` : 'Pick an address first'} onPress={add} disabled={!hit} big />
      </View>

      {firstRun ? (
        <Button
          label="Skip for now"
          kind="ghost"
          onPress={() => {
            updateSettings({ primaryPrompted: true });
            router.back();
          }}
        />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.paper },
  body: { padding: 20, gap: 14 },
  big: { ...font.display, fontSize: 32, lineHeight: 35, color: color.ink },
  small: { fontSize: 14, color: color.inkSoft, lineHeight: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: color.card, padding: 14, borderRadius: radius.md, borderWidth: 1, borderColor: color.line },
  star: { fontSize: 26, color: color.inkMute },
  label: { ...font.title, fontSize: 16, color: color.ink },
  remove: { ...font.label, color: color.danger },
  card: { backgroundColor: color.card, padding: 16, borderRadius: radius.lg, gap: 10, borderWidth: 1, borderColor: color.line },
  input: { height: 48, borderRadius: radius.md, borderWidth: 1.5, borderColor: color.line, paddingHorizontal: 14, fontSize: 16, fontWeight: '600', color: color.ink },
});
