import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { LayerId } from '@areareport/core';

import { ScoreBadge } from './ScoreBadge';

import { LAYER_META, LAYER_ORDER } from '@/lib/layers';
import { color, font, radius, scoreColor, scoreText } from '@/lib/theme';
import type { ReportState } from '@/lib/useReport';

/** Overall in a big scale-colored block, then every sub-score with its verdict and threshold. */
export function SummaryCard({ report, address, onPick }: { report: ReportState; address: string; onPick: (id: LayerId) => void }) {
  const loading = Object.values(report.layers).some((s) => s?.status === 'loading');
  const o = report.overall;
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={[styles.overall, { backgroundColor: o == null ? color.paper2 : scoreColor(o) }]}>
          <Text style={[styles.overallNum, { color: o == null ? color.faint : scoreText(o) }]}>{o == null ? '··' : o}</Text>
          <Text style={[styles.overallLabel, { color: o == null ? color.faint : scoreText(o) }]}>OVERALL</Text>
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.addr} numberOfLines={3}>
            {address}
          </Text>
          {report.leftOut.length > 0 && (
            <Text style={styles.note}>
              {loading ? 'Still loading: ' : 'Left out of the overall: '}
              {report.leftOut.join(', ')}
            </Text>
          )}
        </View>
      </View>
      {LAYER_ORDER.map((id) => {
        const s = report.layers[id];
        const r = s?.status === 'done' ? s.result : undefined;
        const verdict =
          !s || s.status === 'loading'
            ? 'Loading…'
            : s.status === 'error'
              ? 'Couldn’t load — tap to retry'
              : r?.verdict || (r?.available ? '' : 'Not available here yet');
        return (
          <Pressable
            key={id}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: color.paper2 }]}
            onPress={() => (s?.status === 'error' ? report.retry(id) : onPick(id))}
            accessibilityRole="button"
            accessibilityLabel={`${LAYER_META[id].label}: ${r?.available && r.subScore != null ? Math.round(r.subScore) : 'no score'}. ${verdict}`}
          >
            <ScoreBadge score={r?.available ? r.subScore : null} size={36} loading={!s || s.status === 'loading'} />
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>{LAYER_META[id].label}</Text>
              <Text style={[styles.verdict, s?.status === 'error' && styles.err]} numberOfLines={2}>
                {verdict}
              </Text>
              {r?.thresholdNote ? (
                <Text style={styles.threshold} numberOfLines={1}>
                  {r.thresholdNote}
                </Text>
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 16, gap: 2 },
  head: { flexDirection: 'row', gap: 14, alignItems: 'center', paddingBottom: 10, borderBottomWidth: 1.5, borderColor: color.ink, marginBottom: 4 },
  overall: { width: 96, height: 96, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
  overallNum: { ...font.display, fontSize: 48, lineHeight: 52, letterSpacing: -2 },
  overallLabel: { ...font.semi, fontSize: 10, letterSpacing: 1.2 },
  addr: { ...font.displayBold, fontSize: 20, lineHeight: 24, color: color.ink },
  note: { ...font.text, fontSize: 12, color: color.muted },
  row: { flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: color.rule },
  rowLabel: { ...font.semi, fontSize: 14, color: color.ink },
  verdict: { ...font.text, fontSize: 13, lineHeight: 18, color: color.ink },
  err: { ...font.semi, textDecorationLine: 'underline' },
  threshold: { ...font.mono, fontSize: 10.5, color: color.muted, marginTop: 1 },
});
