import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import type { LayerId, Place, TravelMode } from '@areareport/core';

import { Button } from './Button';
import { Legend } from './Legend';
import { RadiusSlider } from './RadiusSlider';
import { ScoreBadge } from './ScoreBadge';

import { LAYER_META } from '@/lib/layers';
import { color, font, radius } from '@/lib/theme';
import type { LayerState } from '@/lib/useReport';

const MODES: { id: TravelMode; label: string }[] = [
  { id: 'walk', label: 'Walk' },
  { id: 'bike', label: 'Bike' },
  { id: 'drive', label: 'Drive' },
];

interface Props {
  id: LayerId;
  state?: LayerState;
  radiusMin: number;
  mode: TravelMode;
  at: { lat: number; lng: number } | null;
  primary?: Place;
  onRadius: (v: number) => void;
  onMode: (m: TravelMode) => void;
  onRetry: () => void;
  onAddPlace: () => void;
}

/** Detail for the active layer: its score + threshold, controls, legend and item list. */
export function LayerPanel({ id, state, radiusMin, mode, at, primary, onRadius, onMode, onRetry, onAddPlace }: Props) {
  const meta = LAYER_META[id];
  const r = state?.status === 'done' ? state.result : undefined;
  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <ScoreBadge score={r?.available ? r.subScore : null} size={52} loading={!state || state.status === 'loading'} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{meta.label}</Text>
          {r?.thresholdNote ? <Text style={styles.small}>{r.thresholdNote}</Text> : null}
        </View>
      </View>

      {state?.status === 'error' && (
        <View style={styles.errBox}>
          <Text style={styles.err}>Couldn't load — {state.error}</Text>
          <Button label="Retry" onPress={onRetry} kind="dark" />
        </View>
      )}
      {r && !r.available && <Text style={styles.verdict}>{r.verdict || 'Not available here yet.'}</Text>}
      {r?.available && <Text style={styles.verdict}>{r.verdict}</Text>}

      {id === 'commute' && (
        <>
          <View style={styles.modes}>
            {MODES.map((m) => (
              <Pressable
                key={m.id}
                onPress={() => onMode(m.id)}
                style={[styles.mode, mode === m.id && styles.modeOn]}
                accessibilityRole="radio"
                accessibilityState={{ checked: mode === m.id }}
              >
                <Text style={[styles.modeText, mode === m.id && { color: '#fff' }]}>{m.label}</Text>
              </Pressable>
            ))}
          </View>
          {!primary && (
            <View style={styles.errBox}>
              <Text style={styles.small}>Add your work or school to see commute times.</Text>
              <Button label="Add a place" onPress={onAddPlace} />
            </View>
          )}
          {at && (
            <Pressable
              onPress={() =>
                Linking.openURL(
                  `https://www.google.com/maps/dir/?api=1&origin=${at.lat},${at.lng}` +
                    (primary ? `&destination=${primary.lat},${primary.lng}` : '') +
                    '&travelmode=transit',
                )
              }
            >
              <Text style={styles.link}>Open transit in Google Maps ↗</Text>
            </Pressable>
          )}
        </>
      )}

      {meta.usesRadius && <RadiusSlider value={radiusMin} onChange={onRadius} />}

      <Legend better={meta.better} worse={meta.worse} />

      {r?.items?.length ? (
        <View style={styles.list}>
          {r.items.slice(0, 60).map((it) => (
            <View key={it.id} style={styles.item}>
              <View style={{ flex: 1 }}>
                <Text style={styles.itemName} numberOfLines={1}>
                  {it.name}
                </Text>
                <Text style={styles.itemKind} numberOfLines={1}>
                  {[it.kind.replace(/[:_]/g, ' · '), it.detail].filter(Boolean).join(' — ')}
                </Text>
              </View>
              {it.minutes != null && <Text style={styles.min}>{Math.round(it.minutes)} min</Text>}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginHorizontal: 16, gap: 12 },
  head: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  title: { ...font.display, fontSize: 28, color: color.ink },
  small: { fontSize: 13, color: color.inkSoft },
  verdict: { ...font.title, fontSize: 16, color: color.ink },
  errBox: { backgroundColor: color.card, borderRadius: radius.md, padding: 12, gap: 8, borderWidth: 1, borderColor: color.line },
  err: { color: color.danger, fontSize: 14, fontWeight: '600' },
  modes: { flexDirection: 'row', gap: 8 },
  mode: { flex: 1, height: 40, borderRadius: 999, borderWidth: 1.5, borderColor: color.line, alignItems: 'center', justifyContent: 'center', backgroundColor: color.card },
  modeOn: { backgroundColor: color.ink, borderColor: color.ink },
  modeText: { ...font.label, color: color.ink },
  link: { ...font.label, color: color.brand, fontSize: 15, paddingVertical: 4 },
  list: { backgroundColor: color.card, borderRadius: radius.md, borderWidth: 1, borderColor: color.line },
  item: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: color.line },
  itemName: { ...font.label, fontSize: 15, color: color.ink },
  itemKind: { fontSize: 12, color: color.inkSoft, textTransform: 'capitalize' },
  min: { ...font.title, ...font.mono, fontSize: 15, color: color.ink },
});
