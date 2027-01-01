// Saved apartments side by side by sub-score. Reports run one apartment at a time (the keyless
// services are rate-limited) and are cached for the session.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { LayerId, LayerResult, SavedApartment } from '@areareport/core';

import { ScoreBadge } from '@/components/ScoreBadge';
import { LAYERS, overallScore } from '@/lib/engine';
import { LAYER_META, LAYER_ORDER } from '@/lib/layers';
import { updateSettings, useStore } from '@/lib/store';
import { color, font, radius } from '@/lib/theme';

type Row = Partial<Record<LayerId, number | null | 'error'>> & { overall?: number | null; done?: boolean };
const cache = new Map<string, Row>();

export default function Compare() {
  const apartments = useStore((s) => s.apartments);
  const places = useStore((s) => s.places);
  const settings = useStore((s) => s.settings);
  const [rows, setRows] = useState<Record<string, Row>>({});
  const ctxKey = `${settings.radiusMin}|${settings.mode}|${places.map((p) => `${p.lat},${p.lng},${p.primary}`).join(';')}`;

  useEffect(() => {
    let cancelled = false;
    const ctrl = new AbortController();
    (async () => {
      for (const a of apartments) {
        const key = `${a.id}|${ctxKey}`;
        const hit = cache.get(key);
        if (hit) {
          setRows((r) => ({ ...r, [a.id]: hit }));
          continue;
        }
        const row: Row = {};
        const results: LayerResult[] = [];
        await Promise.all(
          LAYERS.map(async (l) => {
            try {
              const res = await l.fetch(a, { radiusMin: settings.radiusMin, mode: settings.mode, places, signal: ctrl.signal });
              if (res.error) row[l.id] = 'error';
              else {
                row[l.id] = res.available ? res.subScore : null;
                results.push(res);
              }
            } catch {
              row[l.id] = 'error';
            }
            if (!cancelled) setRows((r) => ({ ...r, [a.id]: { ...row } }));
          }),
        );
        row.overall = overallScore(results);
        row.done = true;
        cache.set(key, row);
        if (cancelled) return;
        setRows((r) => ({ ...r, [a.id]: row }));
      }
    })();
    return () => {
      cancelled = true;
      ctrl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apartments.map((a) => a.id).join(','), ctxKey]);

  if (apartments.length < 2) {
    return (
      <View style={[styles.screen, { padding: 20 }]}>
        <Text style={styles.big}>Save two or more places to compare.</Text>
      </View>
    );
  }

  const open = (a: SavedApartment) => {
    updateSettings({ last: { address: a.address, lat: a.lat, lng: a.lng, aptId: a.id } });
    router.dismissTo({ pathname: '/', params: { apt: a.id } });
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: 16, gap: 10 }}>
      <Text style={styles.small}>Scores 0–100, higher is better. Overall is the plain mean of the available scores.</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={styles.table}>
          <View style={styles.labelsCol}>
            <View style={styles.headCell} />
            <Text style={[styles.rowLabel, styles.overallLabel]}>Overall</Text>
            {LAYER_ORDER.map((id) => (
              <Text key={id} style={styles.rowLabel}>
                {LAYER_META[id].label}
              </Text>
            ))}
          </View>
          {apartments.map((a) => {
            const r = rows[a.id] ?? {};
            return (
              <Pressable key={a.id} style={styles.col} onPress={() => open(a)} accessibilityHint="Opens this report">
                <View style={styles.headCell}>
                  <Text style={styles.colHead} numberOfLines={3}>
                    {a.address.split(',')[0]}
                  </Text>
                  {a.site ? <Text style={styles.colSite}>{a.site}</Text> : null}
                </View>
                <View style={[styles.cell, { height: 56 }]}>
                  <ScoreBadge score={r.overall} size={44} loading={!r.done} />
                </View>
                {LAYER_ORDER.map((id) => {
                  const v = r[id];
                  return (
                    <View key={id} style={styles.cell}>
                      {v === 'error' ? (
                        <Text style={styles.err}>failed</Text>
                      ) : (
                        <ScoreBadge score={v ?? null} size={34} loading={v === undefined && !r.done} />
                      )}
                    </View>
                  );
                })}
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </ScrollView>
  );
}

const ROW = 48;
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.paper },
  big: { ...font.display, fontSize: 26, color: color.ink },
  small: { ...font.text, fontSize: 13, color: color.muted },
  table: { flexDirection: 'row', backgroundColor: color.card, borderRadius: radius.lg, borderWidth: 1, borderColor: color.rule, paddingVertical: 8 },
  labelsCol: { width: 104, paddingLeft: 12 },
  col: { width: 112, alignItems: 'center', borderLeftWidth: StyleSheet.hairlineWidth, borderColor: color.rule },
  headCell: { height: 72, justifyContent: 'center', paddingHorizontal: 8 },
  colHead: { ...font.displayBold, fontSize: 14, color: color.ink, textAlign: 'center' },
  colSite: { ...font.text, fontSize: 11, color: color.muted, textAlign: 'center' },
  rowLabel: { height: ROW, lineHeight: ROW, ...font.semi, color: color.ink, fontSize: 14 },
  overallLabel: { height: 56, lineHeight: 56, },
  cell: { height: ROW, justifyContent: 'center' },
  err: { ...font.semi, color: color.ink, fontSize: 12, textDecorationLine: 'underline' },
});
