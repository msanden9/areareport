// Share → AreaReport lands here. Reads the shared link, finds the address, shows a confirm card,
// and one "Save" tap stores {address, lat, lng, listingUrl, site, savedAt}.
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useShareIntentContext } from 'expo-share-intent';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AddressSearch } from '@/components/AddressSearch';
import { Button } from '@/components/Button';
import { resolveListing, siteOf, type ResolvedListing } from '@/lib/extract';
import { geocode } from '@/lib/geocode';
import { decodeShareHash } from '@/lib/sharelink';
import { parseShare } from '@/lib/shareIntent';
import { importShared, saveApartment, updateSettings } from '@/lib/store';
import { color, font, radius } from '@/lib/theme';

type Phase =
  | { k: 'waiting' }
  | { k: 'reading'; url: string; site: string }
  | { k: 'confirm'; listing: ResolvedListing }
  | { k: 'ask'; url?: string; site?: string; reason: string; hint?: string }
  | { k: 'imported'; count: number };

const SOURCE_NOTE: Record<ResolvedListing['source'], string> = {
  jsonld: "From the listing's address data",
  meta: "From the listing's address tags",
  'og:title': "From the listing's title",
  title: "From the page title",
  'share-title': 'From the shared page title',
  url: 'From the link itself — double-check it',
  typed: 'Picked by you',
};

export default function ShareScreen() {
  const params = useLocalSearchParams<{ url?: string; text?: string }>();
  const { hasShareIntent, shareIntent, resetShareIntent, isReady } = useShareIntentContext();
  const [phase, setPhase] = useState<Phase>({ k: 'waiting' });
  const started = useRef<string | null>(null);

  useEffect(() => {
    const action = params.url
      ? parseShare({ webUrl: params.url })
      : params.text
        ? parseShare({ text: params.text })
        : hasShareIntent
          ? parseShare(shareIntent)
          : null;
    if (!action) {
      // A cold start can reach this screen a moment before the native module answers.
      if (isReady) {
        const t = setTimeout(() => setPhase((p) => (p.k === 'waiting' ? { k: 'ask', reason: 'Nothing was shared. Type the address instead.' } : p)), 1500);
        return () => clearTimeout(t);
      }
      return;
    }
    const key = JSON.stringify(action);
    if (started.current === key) return;
    started.current = key;
    if (hasShareIntent) resetShareIntent(); // clear the App Group copy too, so it isn't re-delivered

    if (action.kind === 'import') {
      const data = decodeShareHash(action.hash);
      if (data) {
        importShared(data);
        if (data.current) updateSettings({ last: { ...data.current } });
        if (data.mode || data.radiusMin) updateSettings({ ...(data.mode ? { mode: data.mode } : {}), ...(data.radiusMin ? { radiusMin: data.radiusMin } : {}) });
        const count = data.apartments.length + data.places.length;
        // A web "#r=" link is just one report: open it.
        if (!count && data.current) router.dismissTo('/');
        else setPhase({ k: 'imported', count });
      } else setPhase({ k: 'ask', reason: "That AreaReport link couldn't be read." });
      return;
    }
    if (action.kind === 'text') {
      setPhase({ k: 'ask', reason: 'Confirm the shared address.', hint: action.text.slice(0, 120) });
      return;
    }
    if (action.kind === 'none') {
      setPhase({ k: 'ask', reason: 'Nothing was shared. Type the address instead.' });
      return;
    }
    setPhase({ k: 'reading', url: action.url, site: action.site });
    resolveListing(action.url, { geocode, shareMeta: action.meta })
      .then((r) =>
        setPhase(r.status === 'found' ? { k: 'confirm', listing: r.listing } : { k: 'ask', url: r.listingUrl, site: r.site, reason: r.reason, hint: r.hint }),
      )
      .catch(() => setPhase({ k: 'ask', url: action.url, site: action.site, reason: 'Couldn’t read the listing. Type the address instead.' }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasShareIntent, shareIntent, isReady, params.url, params.text]);

  const save = (l: Pick<ResolvedListing, 'address' | 'lat' | 'lng'> & { listingUrl?: string; site?: string; city?: string }) => {
    const apt = saveApartment({ address: l.address, lat: l.lat, lng: l.lng, city: l.city, listingUrl: l.listingUrl || undefined, site: l.site || undefined });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    router.dismissTo({ pathname: '/', params: { apt: apt.id } });
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      {(phase.k === 'waiting' || phase.k === 'reading') && (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={color.ink} />
          <Text style={styles.kicker}>{phase.k === 'reading' ? `Reading ${phase.site}…` : 'Opening the shared link…'}</Text>
          {phase.k === 'reading' && (
            <Text style={styles.small} numberOfLines={2}>
              {phase.url}
            </Text>
          )}
        </View>
      )}

      {phase.k === 'confirm' && (
        <View style={styles.card}>
          <Text style={styles.kicker}>{phase.listing.site || 'Listing'}</Text>
          <Text style={styles.address}>{phase.listing.address}</Text>
          <Text style={styles.small}>{SOURCE_NOTE[phase.listing.source]}</Text>
          <Button label="Save" onPress={() => save(phase.listing)} big />
          <Pressable
            onPress={() => setPhase({ k: 'ask', url: phase.listing.listingUrl, site: phase.listing.site, reason: 'Type the right address.', hint: phase.listing.address })}
            style={styles.linkBtn}
          >
            <Text style={styles.link}>Not right? Edit the address</Text>
          </Pressable>
        </View>
      )}

      {phase.k === 'ask' && (
        <View style={styles.card}>
          {phase.site ? <Text style={styles.kicker}>{phase.site}</Text> : null}
          <Text style={styles.title}>What's the address?</Text>
          <Text style={styles.small}>{phase.reason}</Text>
          <View style={{ height: 12 }} />
          <AddressSearch
            initial={phase.hint}
            autoFocus={!phase.hint}
            placeholder="Street, city"
            onPick={(h) =>
              setPhase({
                k: 'confirm',
                listing: { address: h.label, lat: h.lat, lng: h.lng, city: h.city, listingUrl: phase.url ?? '', site: phase.site ?? (phase.url ? siteOf(phase.url) : ''), source: 'typed' },
              })
            }
          />
          {phase.url ? (
            <Pressable onPress={() => Linking.openURL(phase.url!)} style={styles.linkBtn}>
              <Text style={styles.link}>Open the listing to find it</Text>
            </Pressable>
          ) : null}
        </View>
      )}

      {phase.k === 'imported' && (
        <View style={styles.card}>
          <Text style={styles.title}>Imported {phase.count} item{phase.count === 1 ? '' : 's'}</Text>
          <Text style={styles.small}>From an AreaReport share link.</Text>
          <Button label="See saved" onPress={() => router.replace('/saved')} big />
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.paper },
  body: { padding: 20, gap: 16 },
  center: { alignItems: 'center', gap: 12, paddingTop: 60 },
  card: { backgroundColor: color.card, borderRadius: radius.lg, padding: 20, gap: 8, borderWidth: 1, borderColor: color.rule },
  kicker: { ...font.semi, color: color.muted, textTransform: 'uppercase', fontSize: 12, letterSpacing: 0.8 },
  title: { ...font.displayBold, fontSize: 24, color: color.ink },
  address: { ...font.display, fontSize: 30, lineHeight: 34, color: color.ink },
  small: { ...font.text, fontSize: 14, lineHeight: 20, color: color.muted },
  linkBtn: { paddingVertical: 10, alignItems: 'center' },
  link: { ...font.semi, color: color.ink, fontSize: 15, textDecorationLine: 'underline' },
});
