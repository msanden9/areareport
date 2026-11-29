// Main screen: full-screen map, chips + summary in a pull-up sheet. Top-right stays empty.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { LayerId } from '@areareport/core';

import { AddressSearch } from '@/components/AddressSearch';
import { Chips } from '@/components/Chips';
import { LayerPanel } from '@/components/LayerPanel';
import { Legend } from '@/components/Legend';
import { ReportMap, type ReportMapRef } from '@/components/ReportMap';
import { Sheet, type SheetRef } from '@/components/Sheet';
import { SummaryCard } from '@/components/SummaryCard';
import { LAYER_META } from '@/lib/layers';
import { getState, saveApartment, updateSettings, useStore } from '@/lib/store';
import { color, font, radius } from '@/lib/theme';
import { useReport } from '@/lib/useReport';

const PEEK = 196;

export default function Home() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ apt?: string; lat?: string; lng?: string; address?: string }>();
  const apartments = useStore((s) => s.apartments);
  const places = useStore((s) => s.places);
  const settings = useStore((s) => s.settings);
  const [active, setActive] = useState<LayerId>('commute');
  const map = useRef<ReportMapRef>(null);
  const sheet = useRef<SheetRef>(null);

  // What we're looking at: a saved listing, explicit coordinates, or wherever you left off.
  useEffect(() => {
    if (params.apt) {
      const a = getState().apartments.find((x) => x.id === params.apt);
      if (a) updateSettings({ last: { address: a.address, lat: a.lat, lng: a.lng, aptId: a.id } });
    } else if (params.lat && params.lng) {
      updateSettings({ last: { address: params.address ?? 'Dropped pin', lat: Number(params.lat), lng: Number(params.lng) } });
    }
  }, [params.apt, params.lat, params.lng, params.address]);

  const target = settings.last ?? null;
  const at = useMemo(() => (target ? { lat: target.lat, lng: target.lng } : null), [target?.lat, target?.lng]);
  useEffect(() => {
    if (at) map.current?.flyTo(at);
  }, [at]);

  // First visit: skippable prompt for a primary place (work or school).
  useEffect(() => {
    if (!settings.primaryPrompted && places.length === 0) {
      const t = setTimeout(() => router.push({ pathname: '/places', params: { firstRun: '1' } }), 600);
      return () => clearTimeout(t);
    }
  }, [settings.primaryPrompted, places.length]);

  const report = useReport(at, { radiusMin: settings.radiusMin, mode: settings.mode, places });
  const scores = useMemo(() => {
    const o: Partial<Record<LayerId, number | null>> = {};
    for (const [id, s] of Object.entries(report.layers)) {
      if (s?.status === 'done') o[id as LayerId] = s.result.available ? s.result.subScore : null;
    }
    return o;
  }, [report.layers]);
  const savedApt = target?.aptId ? apartments.find((a) => a.id === target.aptId) : undefined;
  const isSaved = !!savedApt || apartments.some((a) => target && Math.abs(a.lat - target.lat) < 1e-5 && Math.abs(a.lng - target.lng) < 1e-5);
  const activeState = report.layers[active];
  const primary = places.find((p) => p.primary);

  const pick = (id: LayerId) => {
    setActive(id);
    sheet.current?.snapTo('half');
  };

  return (
    <View style={styles.screen}>
      <ReportMap
        ref={map}
        at={at}
        active={active}
        result={activeState?.status === 'done' ? activeState.result : undefined}
        bottomInset={PEEK + 20}
        places={places}
      />

      {/* Top-LEFT controls only; the top-right is covered by the phone's status cluster. */}
      <View style={[styles.topLeft, { top: insets.top + 8 }]}>
        <Pressable style={styles.fab} onPress={() => router.push('/saved')} accessibilityLabel="Saved listings and places">
          <Text style={styles.fabText}>Saved{apartments.length ? ` · ${apartments.length}` : ''}</Text>
        </Pressable>
      </View>

      <View style={[styles.legendFloat, { bottom: PEEK + 10 }]} pointerEvents="none">
        <Legend compact better={LAYER_META[active].better} worse={LAYER_META[active].worse} />
      </View>

      <Sheet
        ref={sheet}
        peek={PEEK + insets.bottom}
        header={
          <View style={{ gap: 10, paddingBottom: 10 }}>
            <View style={{ paddingHorizontal: 16 }}>
              <AddressSearch
                key={target ? `${target.lat},${target.lng}` : 'empty'}
                placeholder={target ? target.address : 'Search an address'}
                onFocus={() => sheet.current?.snapTo('full')}
                onPick={(h) => {
                  updateSettings({ last: { address: h.label, lat: h.lat, lng: h.lng } });
                  sheet.current?.snapTo('peek');
                }}
              />
            </View>
            <Chips active={active} onChange={pick} scores={scores} />
          </View>
        }
      >
        <ScrollView contentContainerStyle={{ gap: 16, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
          {target ? (
            <>
              <View style={styles.actions}>
                {!isSaved ? (
                  <Pressable
                    style={[styles.action, styles.actionPrimary]}
                    onPress={() => {
                      const a = saveApartment({ address: target.address, lat: target.lat, lng: target.lng });
                      updateSettings({ last: { ...target, aptId: a.id } });
                    }}
                  >
                    <Text style={[styles.actionText, { color: '#fff' }]}>Save</Text>
                  </Pressable>
                ) : (
                  <View style={[styles.action, styles.actionDone]}>
                    <Text style={styles.actionText}>Saved ✓</Text>
                  </View>
                )}
                {savedApt?.listingUrl ? (
                  <Pressable style={styles.action} onPress={() => Linking.openURL(savedApt.listingUrl!)}>
                    <Text style={styles.actionText}>Listing ↗</Text>
                  </Pressable>
                ) : null}
                <Pressable style={styles.action} onPress={() => router.push('/compare')}>
                  <Text style={styles.actionText}>Compare</Text>
                </Pressable>
                <Pressable style={styles.action} onPress={() => router.push('/places')}>
                  <Text style={styles.actionText}>Places</Text>
                </Pressable>
              </View>
              <SummaryCard report={report} address={target.address} onPick={pick} />
              <LayerPanel
                id={active}
                state={activeState}
                radiusMin={settings.radiusMin}
                mode={settings.mode}
                at={at}
                primary={primary}
                onRadius={(v) => updateSettings({ radiusMin: v })}
                onMode={(m) => updateSettings({ mode: m })}
                onRetry={() => report.retry(active)}
                onAddPlace={() => router.push('/places')}
              />
            </>
          ) : (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>The place around the apartment.</Text>
              <Text style={styles.emptyText}>
                Search an address above, or share a listing from Safari or the apartments.com app: Share → AreaReport.
              </Text>
            </View>
          )}
          <Text style={styles.attr}>
            Map © OpenFreeMap © OpenMapTiles · Data © OpenStreetMap contributors · Routing FOSSGIS Valhalla · Transit MBTA ·
            Crime: City of Boston, City of Cambridge, City of Somerville · Noise: US DOT BTS (for trends)
          </Text>
        </ScrollView>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.paper },
  topLeft: { position: 'absolute', left: 12, flexDirection: 'row', gap: 8 },
  fab: {
    height: 44,
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    backgroundColor: color.ink,
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  fabText: { ...font.label, color: '#fff', fontSize: 15 },
  legendFloat: { position: 'absolute', left: 12 },
  actions: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, flexWrap: 'wrap' },
  action: { height: 40, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1.5, borderColor: color.line, justifyContent: 'center', backgroundColor: color.card },
  actionPrimary: { backgroundColor: color.brand, borderColor: color.brand },
  actionDone: { backgroundColor: color.brandSoft, borderColor: color.brandSoft },
  actionText: { ...font.label, color: color.ink, fontSize: 14 },
  empty: { paddingHorizontal: 20, gap: 8, paddingTop: 8 },
  emptyTitle: { ...font.display, fontSize: 30, lineHeight: 33, color: color.ink },
  emptyText: { fontSize: 15, color: color.inkSoft, lineHeight: 21 },
  attr: { fontSize: 10.5, color: color.inkMute, paddingHorizontal: 16, lineHeight: 15 },
});
