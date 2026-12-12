// Saved listings (each opens its report; the link reopens the original page) + share link.
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { Alert, Linking, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { encodeShareUrl } from '@/lib/sharelink';
import { removeApartment, updateSettings, useStore } from '@/lib/store';
import { color, font, radius } from '@/lib/theme';

const ago = (iso: string) => {
  const d = (Date.now() - Date.parse(iso)) / 86400000;
  return d < 1 ? 'today' : d < 2 ? 'yesterday' : `${Math.floor(d)} days ago`;
};

export default function Saved() {
  const apartments = useStore((s) => s.apartments);
  const places = useStore((s) => s.places);
  const settings = useStore((s) => s.settings);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.body}>
      <View style={styles.bar}>
        <Button label="Compare" kind="dark" onPress={() => router.push('/compare')} disabled={apartments.length < 2} />
        <Button label="Places" kind="ghost" onPress={() => router.push('/places')} />
        <Button
          label="Paste link"
          kind="ghost"
          onPress={async () => {
            const text = (await Clipboard.getStringAsync().catch(() => '')).trim();
            if (!text) return Alert.alert('Nothing to paste', 'Copy a listing link first, or use Share → AreaReport.');
            router.push({ pathname: '/share', params: /^https?:\/\//i.test(text) ? { url: text } : { text } });
          }}
        />
        <Button
          label="Share"
          kind="ghost"
          onPress={() => Share.share({ url: encodeShareUrl({ apartments, places, mode: settings.mode, radiusMin: settings.radiusMin }), message: 'My AreaReport shortlist' })}
          disabled={!apartments.length && !places.length}
        />
      </View>

      {apartments.length === 0 && (
        <View style={styles.empty}>
          <Text style={styles.big}>Nothing saved yet.</Text>
          <Text style={styles.small}>
            In Safari or the apartments.com app, tap Share → AreaReport on a listing. Or search an address on the map and tap Save.
          </Text>
        </View>
      )}

      {apartments.map((a) => (
        <Pressable
          key={a.id}
          style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}
          onPress={() => {
            updateSettings({ last: { address: a.address, lat: a.lat, lng: a.lng, aptId: a.id } });
            router.dismissTo({ pathname: '/', params: { apt: a.id } });
          }}
          onLongPress={() =>
            Alert.alert('Remove this listing?', a.address, [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Remove', style: 'destructive', onPress: () => removeApartment(a.id) },
            ])
          }
          accessibilityHint="Opens the report. Long-press to remove."
        >
          <Text style={styles.kicker}>
            {a.site ?? 'Address'} · {ago(a.savedAt)}
          </Text>
          <Text style={styles.addr}>{a.address}</Text>
          {a.listingUrl ? (
            <Pressable onPress={() => Linking.openURL(a.listingUrl!)} hitSlop={6}>
              <Text style={styles.link}>Open listing ↗</Text>
            </Pressable>
          ) : null}
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.paper },
  body: { padding: 16, gap: 12 },
  bar: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  empty: { gap: 8, paddingTop: 24 },
  big: { ...font.display, fontSize: 30, color: color.ink },
  small: { ...font.text, fontSize: 15, color: color.muted, lineHeight: 21 },
  card: { backgroundColor: color.card, borderRadius: radius.lg, padding: 16, gap: 4, borderWidth: 1, borderColor: color.rule },
  kicker: { ...font.semi, fontSize: 11, color: color.muted, textTransform: 'uppercase', letterSpacing: 0.8 },
  addr: { ...font.displayBold, fontSize: 19, color: color.ink },
  link: { ...font.semi, color: color.ink, paddingTop: 6, textDecorationLine: 'underline' },
});
