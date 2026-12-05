import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { linear, type LayerId, type LayerItem, type TravelMode } from '@areareport/core';

import { Button } from './Button';
import { Legend } from './Legend';
import { RadiusSlider } from './RadiusSlider';
import { ScoreBadge } from './ScoreBadge';

import { LAYER_META } from '@/lib/layers';
import { color, font, radius, scoreColor, scoreText } from '@/lib/theme';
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
  onRadius: (v: number) => void;
  onMode: (m: TravelMode) => void;
  onRetry: () => void;
  onAddPlace: () => void;
}

type Line = { id?: string; name: string; color?: string; type?: number };

/** Minutes pill on the shared scale: ≤3 min best, ≥30 min worst. */
function MinutesPill({ it }: { it: LayerItem }) {
  if (it.minutes == null) return null;
  const s = linear(it.minutes, { best: 3, worst: 30 });
  return (
    <View style={[styles.pill, { backgroundColor: scoreColor(s) }]}>
      <Text style={[styles.pillText, { color: scoreText(s) }]}>
        {it.estimated ? '~' : ''}
        {Math.round(it.minutes)} min
      </Text>
    </View>
  );
}

/** Detail for the active layer: score + threshold, controls, legend, items, links and sources. */
export function LayerPanel({ id, state, radiusMin, mode, onRadius, onMode, onRetry, onAddPlace }: Props) {
  const meta = LAYER_META[id];
  const r = state?.status === 'done' ? state.result : undefined;
  const lines = (r?.extra?.lines as Line[] | undefined) ?? [];
  const needsPlace = id === 'commute' && !!r?.extra?.needsPlace;

  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <ScoreBadge score={r?.available ? r.subScore : null} size={56} loading={!state || state.status === 'loading'} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{meta.label}</Text>
          {r?.thresholdNote ? <Text style={styles.threshold}>{r.thresholdNote}</Text> : null}
        </View>
      </View>

      {state?.status === 'error' && (
        <View style={styles.errBox}>
          <Text style={styles.errText}>Couldn’t load — {state.error}</Text>
          <Button label="Retry" onPress={onRetry} kind="dark" />
        </View>
      )}
      {r ? <Text style={styles.verdict}>{r.verdict || (r.available ? '' : 'Not available here yet.')}</Text> : null}
      {r && !r.available && !needsPlace ? <Text style={styles.small}>Left out of the overall score.</Text> : null}

      {id === 'commute' && (
        <>
          <View style={styles.modes} accessibilityRole="radiogroup">
            {MODES.map((m) => (
              <Pressable
                key={m.id}
                onPress={() => onMode(m.id)}
                style={[styles.mode, mode === m.id && styles.modeOn]}
                accessibilityRole="radio"
                accessibilityState={{ checked: mode === m.id }}
              >
                <Text style={[styles.modeText, mode === m.id && { color: color.paper }]}>{m.label}</Text>
              </Pressable>
            ))}
          </View>
          {needsPlace && <Button label="Add your work or school" onPress={onAddPlace} />}
          {lines.length > 0 && (
            <View style={styles.lines}>
              {lines.slice(0, 14).map((l, i) => (
                <View key={l.id ?? `${l.name}${i}`} style={[styles.line, { borderColor: l.color ? `#${l.color.replace('#', '')}` : color.ink }]}>
                  <Text style={styles.lineText}>{l.name}</Text>
                </View>
              ))}
            </View>
          )}
        </>
      )}

      {meta.usesRadius && <RadiusSlider value={radiusMin} onChange={onRadius} />}

      <Legend unit={meta.unit} />

      {r?.note ? <Text style={styles.small}>{r.note}</Text> : null}

      {r?.links?.map((l) => (
        <Pressable key={l.url} onPress={() => Linking.openURL(l.url)} accessibilityRole="link">
          <Text style={styles.link}>{l.label} ↗</Text>
        </Pressable>
      ))}

      {r?.items?.length ? (
        <View style={styles.list}>
          {r.items.slice(0, 80).map((it) => (
            <View key={it.id} style={styles.item}>
              <View style={{ flex: 1 }}>
                <Text style={styles.itemName} numberOfLines={1}>
                  {it.kind === 'place:primary' ? '★ ' : ''}
                  {it.name}
                </Text>
                {it.detail ? (
                  <Text style={styles.itemKind} numberOfLines={1}>
                    {it.detail}
                  </Text>
                ) : null}
              </View>
              <MinutesPill it={it} />
            </View>
          ))}
        </View>
      ) : null}

      {r?.sources?.length ? <Text style={styles.sources}>Sources: {r.sources.join(' · ')}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginHorizontal: 16, gap: 12 },
  head: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  title: { ...font.display, fontSize: 30, color: color.ink },
  threshold: { ...font.mono, fontSize: 11.5, color: color.muted, marginTop: 2 },
  verdict: { ...font.semi, fontSize: 16, lineHeight: 22, color: color.ink },
  small: { ...font.text, fontSize: 13, lineHeight: 18, color: color.muted },
  errBox: { borderRadius: radius.md, padding: 12, gap: 10, borderWidth: 1.5, borderStyle: 'dashed', borderColor: color.ink },
  errText: { ...font.semi, color: color.ink, fontSize: 14 },
  modes: { flexDirection: 'row', gap: 8 },
  mode: { flex: 1, height: 40, borderRadius: 999, borderWidth: 1.5, borderColor: color.ink, alignItems: 'center', justifyContent: 'center' },
  modeOn: { backgroundColor: color.ink },
  modeText: { ...font.semi, color: color.ink },
  lines: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  line: { borderLeftWidth: 4, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: color.paper2, borderRadius: 4 },
  lineText: { ...font.mono, fontSize: 12, color: color.ink },
  link: { ...font.semi, color: color.ink, fontSize: 15, textDecorationLine: 'underline', paddingVertical: 4 },
  list: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: color.rule },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: color.rule },
  itemName: { ...font.semi, fontSize: 15, color: color.ink },
  itemKind: { ...font.text, fontSize: 12.5, color: color.muted },
  pill: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, minWidth: 58, alignItems: 'center' },
  pillText: { ...font.mono, fontSize: 12.5 },
  sources: { ...font.text, fontSize: 11, color: color.muted, lineHeight: 16 },
});
