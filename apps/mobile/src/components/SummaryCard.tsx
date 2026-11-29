import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { LayerId } from '@areareport/core';

import { ScoreBadge } from './ScoreBadge';

import { LAYER_META, LAYER_ORDER } from '@/lib/layers';
import { color, font, radius } from '@/lib/theme';
import type { ReportState } from '@/lib/useReport';

/** Overall + every sub-score with its one-line verdict. Tapping a row switches the active layer. */
export function SummaryCard({ report, address, onPick }: { report: ReportState; address: string; onPick: (id: LayerId) => void }) {
  const loading = Object.values(report.layers).some((s) => s?.status === 'loading');
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <ScoreBadge score={report.overall} size={64} loading={report.overall == null && loading} />
        <View style={{ flex: 1 }}>
          <Text style={styles.kicker}>AreaReport</Text>
          <Text style={styles.addr} numberOfLines={2}>
            {address}
          </Text>
        </View>
      </View>
      {report.leftOut.length > 0 && !loading && (
        <Text style={styles.note}>Overall leaves out: {report.leftOut.join(', ')}.</Text>
      )}
      {LAYER_ORDER.map((id) => {
        const s = report.layers[id];
        const r = s?.status === 'done' ? s.result : undefined;
        const verdict =
          !s || s.status === 'loading'
            ? 'Loading…'
            : s.status === 'error'
              ? "Couldn't load — tap to retry"
              : !r?.available
                ? r?.verdict || 'Not available here yet'
                : r.verdict;
        return (
          <Pressable
            key={id}
            style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
            onPress={() => (s?.status === 'error' ? report.retry(id) : onPick(id))}
            accessibilityRole="button"
            accessibilityLabel={`${LAYER_META[id].label}: ${r?.subScore != null ? Math.round(r.subScore) : 'no score'}. ${verdict}`}
          >
            <ScoreBadge score={r?.available ? r.subScore : null} size={34} loading={!s || s.status === 'loading'} />
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>{LAYER_META[id].label}</Text>
              <Text style={[styles.verdict, s?.status === 'error' && { color: color.danger }]} numberOfLines={2}>
                {verdict}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 16, backgroundColor: color.card, borderRadius: radius.lg, padding: 16, gap: 10, borderWidth: 1, borderColor: color.line },
  head: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  kicker: { ...font.label, fontSize: 11, color: color.brand, textTransform: 'uppercase' },
  addr: { ...font.title, fontSize: 19, color: color.ink },
  note: { fontSize: 12, color: color.inkSoft },
  row: { flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 2 },
  rowLabel: { ...font.label, fontSize: 14, color: color.ink },
  verdict: { fontSize: 13, color: color.inkSoft },
});
