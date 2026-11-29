import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { runLayer, overallScore, LAYER_IDS, RADIUS_LAYERS, type LayerId, type Place, type SavedApartment, type Suggestion, type TravelMode, type ReportContext } from '@areareport/core';
import { MapView } from '../map/MapView';
import { Search, Chips, Legend, Toast, type LegendSpec, CHIP_LABEL } from './ui';
import { Summary, Detail, type LayerState } from './panel';
import { PlacesEditor, PrimaryPrompt, SaveForm, SavedList, Compare } from './saved';
import * as store from '../store';
import type { Current, ScoreSnapshot } from '../store';

const EXAMPLES: Current[] = [
  { address: '360 Huntington Ave, Boston, MA 02115', lat: 42.33963, lng: -71.08877, city: 'Boston' },
  { address: '1 Brattle Square, Cambridge, MA 02138', lat: 42.37352, lng: -71.12131, city: 'Cambridge' },
  { address: '9 Harvard Street, Brookline, MA 02445', lat: 42.33183, lng: -71.12087, city: 'Brookline' },
];

const useWide = () => {
  const q = '(min-width: 900px)';
  const [wide, setWide] = useState(() => window.matchMedia(q).matches);
  useEffect(() => { const m = window.matchMedia(q); const f = () => setWide(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  return wide;
};

const SNAPS = [0.3, 0.58, 0.92];

export function App() {
  const wide = useWide();
  const [prefs, setPrefs] = useState(store.loadPrefs);
  const [places, setPlaces] = useState<Place[]>(store.loadPlaces);
  const [apartments, setApartments] = useState<SavedApartment[]>(store.loadApartments);
  const [scores, setScores] = useState<Record<string, ScoreSnapshot>>(store.loadScores);
  const [current, setCurrent] = useState<Current | null>(null);
  const [layers, setLayers] = useState<Partial<Record<LayerId, LayerState>>>({});
  const [tab, setTab] = useState<'report' | 'saved'>('report');
  const [saving, setSaving] = useState(false);
  const [compare, setCompare] = useState(false);
  const [scoring, setScoring] = useState<string | null>(null);
  const [prompt, setPrompt] = useState(false);
  const [toast, setToast] = useState('');
  const [snap, setSnap] = useState(1);
  const [drag, setDrag] = useState<number | null>(null);
  const gen = useRef<Partial<Record<LayerId, number>>>({});
  const toastT = useRef<ReturnType<typeof setTimeout>>();

  const say = (t: string) => { setToast(t); clearTimeout(toastT.current); toastT.current = setTimeout(() => setToast(''), 3200); };
  const active = prefs.layer;
  const setPref = (p: Partial<store.Prefs>) => setPrefs(old => { const n = { ...old, ...p }; store.savePrefs(n); return n; });
  const updatePlaces = (p: Place[]) => { setPlaces(p); store.savePlaces(p); };
  const updateApartments = (a: SavedApartment[]) => { setApartments(a); store.saveApartments(a); };

  // Hash on first load: a share imports everything; a report link just opens.
  useEffect(() => {
    const h = store.readHash();
    if (!h) return;
    const { state } = h;
    if (h.kind === 'share') {
      const a = store.mergeBy(store.loadApartments(), state.apartments);
      const mine = store.loadPlaces();
      const theirs = mine.length ? state.places.map(p => ({ ...p, primary: false })) : state.places;
      const pl = store.mergeBy(mine, theirs);
      updateApartments(a.merged); updatePlaces(pl.merged);
      say(`Imported ${a.added} apartment${a.added === 1 ? '' : 's'} and ${pl.added} place${pl.added === 1 ? '' : 's'}`);
      setPref({ prompted: true });
    }
    if (state.mode || state.radiusMin) setPref({ ...(state.mode ? { mode: state.mode } : {}), ...(state.radiusMin ? { radiusMin: state.radiusMin } : {}) });
    if (state.current) setCurrent(state.current);
    else if (h.kind === 'share' && state.apartments[0]) setTab('saved');
  }, []);

  const ctxFor = (cur: Current, over: Partial<ReportContext> = {}): ReportContext => ({
    radiusMin: prefs.radiusMin, mode: prefs.mode, places, city: cur.city, ...over,
  });

  const load = (ids: LayerId[], cur: Current, ctx: ReportContext) => {
    setLayers(old => { const n = { ...old }; for (const id of ids) n[id] = 'loading'; return n; });
    for (const id of ids) {
      const g = (gen.current[id] ?? 0) + 1;
      gen.current[id] = g;
      runLayer(id, cur, ctx).then(r => {
        if (gen.current[id] !== g) return;
        setLayers(old => ({ ...old, [id]: r }));
      });
    }
  };

  const placesKey = places.map(p => `${p.id}:${p.lat}:${p.lng}:${p.primary}:${p.label}`).join('|');
  const curKey = current ? `${current.lat},${current.lng}` : '';
  const prev = useRef({ cur: '', commute: '', radius: 0 });
  useEffect(() => {
    const p = prev.current;
    const ck = `${placesKey}|${prefs.mode}`;
    if (current) {
      if (p.cur !== curKey) {
        setLayers({});
        load(LAYER_IDS, current, ctxFor(current));
        if (!places.length && !prefs.prompted) setPrompt(true);
      } else {
        if (p.commute !== ck) load(['commute'], current, ctxFor(current));
        if (p.radius !== prefs.radiusMin) load(RADIUS_LAYERS, current, ctxFor(current));
      }
      store.writeReportHash(current, prefs.mode, prefs.radiusMin);
    }
    prev.current = { cur: curKey, commute: ck, radius: prefs.radiusMin };
  }, [curKey, placesKey, prefs.mode, prefs.radiusMin]);

  // Keep a score snapshot for the compare view whenever a saved apartment's report completes.
  const saved = current ? apartments.find(a => Math.abs(a.lat - current.lat) < 1e-5 && Math.abs(a.lng - current.lng) < 1e-5) : undefined;
  useEffect(() => {
    if (!saved || LAYER_IDS.some(id => !layers[id] || layers[id] === 'loading')) return;
    const done = layers as Record<LayerId, Exclude<LayerState, 'loading'>>;
    const snapS: ScoreSnapshot = {
      overall: overallScore(done, LAYER_IDS).overall,
      scores: Object.fromEntries(LAYER_IDS.map(id => [id, done[id].error ? null : done[id].subScore])),
      at: new Date().toISOString(), radiusMin: prefs.radiusMin, mode: prefs.mode,
    };
    setScores(old => { const n = { ...old, [saved.id]: snapS }; store.saveScores(n); return n; });
  }, [layers, saved?.id]);

  // Compare: score saved apartments that have no snapshot yet, one at a time (services are rate-limited).
  useEffect(() => {
    if (!compare) return;
    let stop = false;
    (async () => {
      for (const a of apartments) {
        if (stop) return;
        if (scores[a.id]) continue;
        setScoring(a.address.split(',')[0]);
        const ctx: ReportContext = { radiusMin: prefs.radiusMin, mode: prefs.mode, places, city: a.city };
        const res = Object.fromEntries(await Promise.all(LAYER_IDS.map(async id => [id, await runLayer(id, a, ctx)])));
        const snapS: ScoreSnapshot = {
          overall: overallScore(res, LAYER_IDS).overall,
          scores: Object.fromEntries(LAYER_IDS.map(id => [id, res[id].error ? null : res[id].subScore])),
          at: new Date().toISOString(), radiusMin: prefs.radiusMin, mode: prefs.mode,
        };
        setScores(old => { const n = { ...old, [a.id]: snapS }; store.saveScores(n); return n; });
      }
      setScoring(null);
    })();
    return () => { stop = true; };
  }, [compare]);

  const open = (s: Suggestion | Current) => {
    setCurrent({ address: s.address, lat: s.lat, lng: s.lng, city: s.city });
    setTab('report'); setSaving(false); setCompare(false);
    if (!wide) setSnap(1);
  };

  const share = async () => {
    const url = store.shareUrl({ apartments, places, current: current ?? undefined, mode: prefs.mode, radiusMin: prefs.radiusMin });
    try { await navigator.clipboard.writeText(url); say('Share link copied'); }
    catch { window.prompt('Copy this share link', url); }
  };

  const primary = places.find(p => p.primary) ?? places[0];
  const result = active && layers[active] && layers[active] !== 'loading' ? layers[active] as Exclude<LayerState, 'loading'> : null;
  const legend: LegendSpec | null = !current || !result || !result.available || result.error ? null : ({
    commute: primary ? { title: `${prefs.mode === 'walk' ? 'Walking' : prefs.mode === 'bike' ? 'Biking' : 'Driving'} time from ${primary.label}`, better: '', worse: '', ticks: ['5', '10', '15', '20', '30', '45 min'], kind: 'scale' } : null,
    food: { title: 'Places to eat · density', better: 'More', worse: 'Fewer', kind: 'heat-good' },
    daily: { title: 'Groceries, pharmacies, stops, parks', better: 'More', worse: 'Fewer', kind: 'heat-good' },
    crime: { title: 'Reported incidents · 12 months', better: 'Fewer', worse: 'More', kind: 'heat-bad' },
    noise: { title: 'Road, rail and air noise', better: '', worse: '', ticks: ['≤50', '55', '60', '65', '70', '75+ dB'], kind: 'scale' },
    parking: { title: 'Garages and lots · walk time', better: '', worse: '', ticks: ['1', `${Math.round(prefs.radiusMin / 2)}`, `${prefs.radiusMin} min`], kind: 'scale' },
  } as Record<LayerId, LegendSpec | null>)[active];

  const zoomHint = (wide ? 0 : -0.9) + (active === 'commute' ? (prefs.mode === 'drive' ? 11 : prefs.mode === 'bike' ? 12 : 13.2)
    : active === 'crime' ? 14.6 : active === 'noise' ? 14.2 : 15.4 - Math.log2(prefs.radiusMin / 5) * 0.95);
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const sheetH = drag ?? Math.round(SNAPS[snap] * vh);
  const padding = wide ? { top: 40, right: 460, bottom: 40, left: 40 } : { top: 110, right: 20, bottom: Math.min(sheetH, vh * 0.58) + 10, left: 20 };

  const onGrab = (e: PointerEvent) => {
    const startY = e.clientY, startH = sheetH;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    let moved = false;
    const move = (ev: PointerEvent) => { moved = true; setDrag(Math.max(vh * 0.2, Math.min(vh * 0.95, startH + (startY - ev.clientY)))); };
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
      const h = startH + (startY - ev.clientY);
      if (!moved) setSnap(s => (s + 1) % SNAPS.length);
      else setSnap(SNAPS.map((f, i) => [Math.abs(f * vh - h), i]).sort((a, b) => a[0] - b[0])[0][1]);
      setDrag(null);
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };

  return (
    <div class={`app ${wide ? 'wide' : 'narrow'}`}>
      <MapView center={current} result={result} active={active} padding={padding} zoomHint={zoomHint}
        fit={active === 'commute' && primary ? [primary] : undefined} />

      <div class="topbar">
        <div class="brand" aria-label="AreaReport"><span class="brand-mark" aria-hidden="true" />AreaReport</div>
        <Search onPick={open} placeholder={current ? 'Check another address…' : 'Type an address…'} />
      </div>
      {legend && <Legend spec={legend} />}

      <aside class={`panel ${drag != null ? 'dragging' : ''}`} style={!wide ? { height: `${sheetH}px` } : undefined} aria-label="Report">
        {!wide && <button class="grab" onPointerDown={onGrab as never} aria-label="Resize panel"><span /></button>}
        <header class="panel-head">
          <div class="tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'report'} class={tab === 'report' ? 'on' : ''} onClick={() => setTab('report')}>Report</button>
            <button role="tab" aria-selected={tab === 'saved'} class={tab === 'saved' ? 'on' : ''} onClick={() => setTab('saved')}>Saved <span class="count">{apartments.length}</span></button>
          </div>
          <button class="btn btn-ghost btn-sm" onClick={share} disabled={!current && !apartments.length}>Share</button>
        </header>

        <div class="panel-body">
          {tab === 'saved' ? (
            <section>
              <h3 class="sec-title">Saved apartments</h3>
              <SavedList apartments={apartments} scores={scores} currentAddress={current?.address}
                onOpen={a => open(a)} onCompare={() => setCompare(true)}
                onRemove={a => { updateApartments(apartments.filter(x => x.id !== a.id)); say('Removed'); }} />
              <PlacesEditor places={places} onChange={updatePlaces} />
            </section>
          ) : !current ? (
            <section class="intro">
              <h1>What’s it like to live there?</h1>
              <p>Type an address to see the commute, food, daily needs, crime, noise and parking around it — each scored 0–100 against fixed thresholds.</p>
              <h4>Try one</h4>
              <ul class="examples">{EXAMPLES.map(e => <li key={e.address}><button class="example" onClick={() => open(e)}>{e.address}</button></li>)}</ul>
              <p class="muted small">Full coverage in Boston, Cambridge, Somerville and Brookline. Elsewhere in the US: everything but crime.</p>
            </section>
          ) : (
            <>
              <div class="addr">
                <h2 class="addr-title">{current.address.split(',')[0]}</h2>
                <p class="addr-sub">{current.address.split(',').slice(1).join(',').trim()}</p>
                {saved ? <span class="saved-tag">Saved{saved.listingUrl && <> · <a href={saved.listingUrl} target="_blank" rel="noopener">listing ↗</a></>}</span>
                  : !saving && <button class="btn btn-brand btn-sm" onClick={() => setSaving(true)}>Save apartment</button>}
              </div>
              {saving && <SaveForm onCancel={() => setSaving(false)} onSave={(url, note) => {
                const site = /^https?:\/\/(?:www\.)?([^/]+)/i.exec(url)?.[1];
                updateApartments([...apartments, { id: store.uid(), address: current.address, lat: current.lat, lng: current.lng, city: current.city, listingUrl: url || undefined, site, note: note || undefined, savedAt: new Date().toISOString() }]);
                setSaving(false); say('Saved — see the Saved tab to compare');
              }} />}
              <div class="chips-wrap"><Chips ids={LAYER_IDS} active={active} onPick={id => setPref({ layer: id })} layers={layers} /></div>
              <Summary layers={layers} active={active} onPick={id => setPref({ layer: id })} onRetry={id => load([id], current, ctxFor(current))} />
              <h3 class="sec-title">{CHIP_LABEL[active]}</h3>
              <Detail id={active} state={layers[active]} radius={prefs.radiusMin} mode={prefs.mode} places={places}
                onRadius={n => setPref({ radiusMin: n })} onMode={m => setPref({ mode: m as TravelMode })}
                onRetry={() => load([active], current, ctxFor(current))} onAddPlace={() => setPrompt(true)}
                placesEditor={<PlacesEditor places={places} onChange={updatePlaces} />} />
              <p class="attrib">Map © OpenStreetMap contributors, OpenFreeMap. Routing © FOSSGIS Valhalla. Transit: MBTA. Crime: Boston, Cambridge, Somerville open data. Noise: U.S. DOT BTS.</p>
            </>
          )}
        </div>
      </aside>

      {prompt && <PrimaryPrompt onSkip={() => { setPrompt(false); setPref({ prompted: true }); }}
        onSave={p => { updatePlaces([...places.map(q => ({ ...q, primary: false })), p]); setPrompt(false); setPref({ prompted: true, layer: 'commute' }); }} />}
      {compare && <Compare apartments={apartments} scores={scores} scoring={scoring} onClose={() => setCompare(false)} onOpen={a => open(a)} />}
      <Toast text={toast} />
    </div>
  );
}
