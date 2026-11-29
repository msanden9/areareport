import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { GeocodeHit } from '@/lib/extract';
import { photonSearch } from '@/lib/photon';
import { color, font, radius } from '@/lib/theme';

interface Props {
  onPick: (hit: GeocodeHit) => void;
  placeholder?: string;
  initial?: string;
  autoFocus?: boolean;
  onFocus?: () => void;
}

/** Address autocomplete (Photon), debounced 350 ms; cached and rate-limited in lib/photon. */
export function AddressSearch({ onPick, placeholder = 'Search an address', initial = '', autoFocus, onFocus }: Props) {
  const [q, setQ] = useState(initial);
  const [hits, setHits] = useState<GeocodeHit[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const picked = useRef(false);

  useEffect(() => {
    if (picked.current) {
      picked.current = false;
      return;
    }
    if (q.trim().length < 3) {
      setHits([]);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setBusy(true);
      setErr(null);
      try {
        setHits(await photonSearch(q, { signal: ctrl.signal }));
      } catch {
        if (!ctrl.signal.aborted) setErr("Couldn't search — check your connection");
      } finally {
        if (!ctrl.signal.aborted) setBusy(false);
      }
    }, 350);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);

  return (
    <View>
      <View style={styles.field}>
        <Text style={styles.icon}>⌕</Text>
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder={placeholder}
          placeholderTextColor={color.inkMute}
          style={styles.input}
          autoFocus={autoFocus}
          onFocus={onFocus}
          autoCorrect={false}
          returnKeyType="search"
          clearButtonMode="while-editing"
          accessibilityLabel={placeholder}
        />
        {busy && <ActivityIndicator color={color.brand} />}
      </View>
      {err && <Text style={styles.err}>{err}</Text>}
      {hits.length > 0 && (
        <View style={styles.list}>
          {hits.map((h, i) => (
            <Pressable
              key={`${h.lat},${h.lng},${i}`}
              style={({ pressed }) => [styles.hit, pressed && { backgroundColor: color.brandSoft }]}
              onPress={() => {
                picked.current = true;
                setQ(h.label);
                setHits([]);
                onPick(h);
              }}
            >
              <Text style={styles.hitText} numberOfLines={2}>
                {h.label}
              </Text>
            </Pressable>
          ))}
          <Text style={styles.attr}>Search by Photon · © OpenStreetMap contributors</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 50,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    backgroundColor: color.card,
    borderWidth: 1.5,
    borderColor: color.line,
  },
  icon: { fontSize: 22, color: color.inkSoft, marginTop: -2 },
  input: { flex: 1, fontSize: 17, color: color.ink, fontWeight: '600' },
  err: { color: color.danger, marginTop: 6, fontSize: 13 },
  list: {
    marginTop: 6,
    borderRadius: radius.md,
    backgroundColor: color.card,
    borderWidth: 1,
    borderColor: color.line,
    overflow: 'hidden',
  },
  hit: { paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: color.line },
  hitText: { ...font.label, fontSize: 15, color: color.ink },
  attr: { fontSize: 11, color: color.inkMute, padding: 8 },
});
