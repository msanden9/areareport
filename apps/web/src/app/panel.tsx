import type { ComponentChildren } from 'preact';
import { overallScore, LAYER_IDS, ROUTE_TYPE, colorFor, textOn, type LayerId, type LayerResult, type LayerItem, type Place, type TravelMode, type MbtaRoute } from '@areareport/core';
import { Badge, MinPill, ModeToggle, RadiusSlider, VirtualList, CHIP_LABEL } from './ui';

export type LayerState = LayerResult | 'loading';

export function Summary({ layers, onPick, onRetry, active }: {
  layers: Partial<Record<LayerId, LayerState>>; onPick: (id: LayerId) => void; onRetry: (id: LayerId) => void; active: LayerId;
}) {
  const done = Object.fromEntries(Object.entries(layers).filter(([, v]) => v && v !== 'loading')) as Partial<Record<LayerId, LayerResult>>;
  const loading = LAYER_IDS.filter(id => layers[id] === 'loading');
  const o = overallScore(done, LAYER_IDS);
  const left = o.excluded.filter(id => !loading.includes(id));
  return (
    <section class="summary" aria-label="Summary">
      <div class="overall" style={o.overall != null ? { background: colorFor(o.overall), color: textOn(o.overall) } : undefined}>
        <div class="overall-num" aria-label={o.overall != null ? `Overall ${o.overall} of 100` : 'Overall pending'}>{o.overall ?? '··'}</div>
        <div class="overall-txt">
          <div class="overall-label">Overall</div>
          <div class="overall-sub">
            {loading.length ? `Scoring ${loading.length} more layer${loading.length > 1 ? 's' : ''}…` : `Mean of ${o.included.length} sub-score${o.included.length === 1 ? '' : 's'}`}
          </div>
        </div>
      </div>
      {left.length > 0 && !loading.length && (
        <p class="overall-note">Left out: {left.map(id => `${CHIP_LABEL[id]} (${noteFor(layers[id])})`).join(', ')}.</p>
      )}
      <ul class="rows">
        {LAYER_IDS.map(id => {
          const r = layers[id];
          return (
            <li key={id} class={`row ${id === active ? 'on' : ''}`}>
              <button class="row-main" onClick={() => onPick(id)} aria-label={`${CHIP_LABEL[id]} details`}>
                <span class="row-name">{CHIP_LABEL[id]}</span>
                {r === 'loading' || !r ? <span class="badge badge-md badge-load" aria-label="loading" />
                  : r.error ? <span class="badge badge-md badge-na">!</span>
                    : <Badge score={r.subScore} />}
                <span class="row-verdict">
                  {r === 'loading' || !r ? <span class="skeleton" /> : r.error ? 'Couldn’t load' : r.verdict}
                </span>
              </button>
              {r && r !== 'loading' && r.error && <button class="retry" onClick={() => onRetry(id)}>Couldn’t load — retry</button>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function noteFor(r: LayerState | undefined): string {
  if (!r || r === 'loading') return 'pending';
  if (r.error) return 'couldn’t load';
  if (!r.available) return r.extra?.needsPlace ? 'no primary place' : 'not available here';
  return 'no score';
}

function Row({ item, radius }: { item: LayerItem; radius: number }) {
  return (
    <div class="item">
      <div class="item-txt"><span class="item-name">{item.name}</span>{item.detail && <span class="item-detail">{item.detail}</span>}</div>
      <MinPill minutes={item.minutes} radius={radius} estimated={item.estimated} />
    </div>
  );
}

function Footer({ r }: { r: LayerResult }) {
  return (
    <footer class="detail-foot">
      <p class="mono thresh">Score: {r.thresholdNote}</p>
      {r.note && <p class="note">{r.note}</p>}
      {r.sources?.length ? <p class="sources">{r.sources.join(' · ')}</p> : null}
    </footer>
  );
}

export interface DetailProps {
  id: LayerId; state: LayerState | undefined; radius: number; mode: TravelMode; places: Place[];
  onRadius: (n: number) => void; onMode: (m: TravelMode) => void; onRetry: () => void; onAddPlace: () => void;
  placesEditor: ComponentChildren;
}

export function Detail(p: DetailProps) {
  const { id, state, radius } = p;
  const showRadius = id === 'food' || id === 'daily' || id === 'parking';
  return (
    <section class="detail" aria-label={`${CHIP_LABEL[id]} detail`}>
      <div class="detail-controls">
        {showRadius && <RadiusSlider value={radius} onChange={p.onRadius} />}
        {id === 'commute' && <ModeToggle mode={p.mode} onChange={p.onMode} />}
      </div>
      {!state || state === 'loading' ? <div class="detail-loading"><span class="skeleton" /><span class="skeleton short" /><span class="skeleton" /></div>
        : state.error ? (
          <div class="error-box" role="alert">
            <p><strong>Couldn’t load {CHIP_LABEL[id].toLowerCase()}.</strong> The service didn’t answer ({state.error}). The overall score leaves it out for now.</p>
            <button class="btn" onClick={p.onRetry}>Couldn’t load — retry</button>
          </div>
        ) : <Body {...p} r={state} />}
    </section>
  );
}

function Body(p: DetailProps & { r: LayerResult }) {
  const { r, radius } = p;
  if (r.id === 'commute') return <Commute {...p} />;
  if (!r.available) return <div class="na-box"><p><strong>{r.verdict}</strong></p>{r.note && <p class="note">{r.note}</p>}</div>;
  if (r.id === 'noise') {
    const db = r.extra?.db as number | null;
    return (<>
      <div class="bigstat"><span class="bigstat-num mono">{db ?? '<45'}</span><span class="bigstat-unit">dB</span><span class="bigstat-txt">{r.verdict}</span></div>
      <Footer r={r} />
    </>);
  }
  if (r.id === 'crime') {
    const top = (r.extra?.top ?? []) as [string, number][];
    const max = top[0]?.[1] ?? 1;
    return (<>
      <div class="stats">
        <div><span class="mono">{String(r.extra?.total ?? 0)}</span>incidents ≤400 m</div>
        <div><span class="mono">{String(r.extra?.violent ?? 0)}</span>violent</div>
        <div><span class="mono">{String(r.extra?.weighted ?? 0)}</span>weighted</div>
      </div>
      {top.length > 0 && <><h4>Most reported</h4>
        <ul class="bars">{top.map(([name, n]) => <li key={name}><span>{name}</span><i style={{ width: `${(n / max) * 100}%` }} /><b class="mono">{n}</b></li>)}</ul></>}
      {r.items.length > 0 && <><h4>Most recent nearby</h4><VirtualList items={r.items} keyOf={i => i.id} row={i => <Row item={i} radius={radius} />} /></>}
      <Footer r={r} />
    </>);
  }
  if (r.id === 'daily') {
    const nearest = (r.extra?.nearest ?? {}) as Record<string, number | null>;
    const tiles: [string, string][] = [['grocery', 'Grocery'], ['pharmacy', 'Pharmacy'], ['transit', 'Transit'], ['park', 'Park']];
    return (<>
      <div class="tiles">{tiles.map(([k, l]) => (
        <div key={k} class="tile"><span class="tile-l">{l}</span><MinPill minutes={nearest[k] ?? undefined} radius={20} />{nearest[k] == null && <span class="mono">30+ min</span>}</div>
      ))}</div>
      <h4>Within {radius} min <span class="count">{r.items.length}</span></h4>
      <VirtualList items={r.items} keyOf={i => i.id} row={i => <Row item={i} radius={radius} />} />
      <Footer r={r} />
    </>);
  }
  return (<>
    {r.id === 'food' && <div class="stats">
      <div><span class="mono">{r.items.filter(i => i.kind.startsWith('restaurant')).length}</span>restaurants</div>
      <div><span class="mono">{String(r.extra?.cafes ?? 0)}</span>cafés</div>
      <div><span class="mono">{String(r.extra?.quick ?? 0)}</span>quick bites</div>
    </div>}
    {r.id === 'parking' && <div class="stats">
      <div><span class="mono">{String(r.extra?.garages ?? 0)}</span>garages</div>
      <div><span class="mono">{String(r.extra?.lots ?? 0)}</span>lots</div>
    </div>}
    <h4>Within {radius} min <span class="count">{r.items.length}</span></h4>
    {r.items.length ? <VirtualList items={r.items} keyOf={i => i.id} row={i => <Row item={i} radius={radius} />} /> : <p class="muted">Nothing within {radius} minutes. Drag the slider to widen.</p>}
    <Footer r={r} />
  </>);
}

function Commute(p: DetailProps & { r: LayerResult }) {
  const { r } = p;
  const lines = (r.extra?.lines ?? []) as MbtaRoute[];
  const stops = r.items.filter(i => i.kind === 'transit:stop');
  const places = r.items.filter(i => i.kind.startsWith('place'));
  return (<>
    {r.extra?.needsPlace ? (
      <div class="na-box"><p><strong>Where do you go most?</strong> Add work or school to score the commute and draw travel-time bands.</p>
        <button class="btn btn-brand" onClick={p.onAddPlace}>Add a place</button></div>
    ) : (
      <>
        <h4>Times from here · {p.mode}</h4>
        <ul class="list">{places.map(i => <li key={i.id}><Row item={{ ...i, name: i.kind === 'place:primary' ? `${i.name} ★` : i.name }} radius={45} /></li>)}</ul>
      </>
    )}
    {p.placesEditor}
    {stops.length > 0 && <><h4>Nearest MBTA stops</h4><ul class="list">{stops.map(i => <li key={i.id}><Row item={i} radius={15} /></li>)}</ul></>}
    {lines.length > 0 && <><h4>Lines nearby</h4><div class="lines">{lines.map(l => (
      <span key={l.id} class="line" title={ROUTE_TYPE[l.type]} style={{ borderColor: l.color ? `#${l.color}` : undefined }}>{l.name}</span>
    ))}</div></>}
    {r.links?.map(l => <a key={l.url} class="btn btn-ghost ext" href={l.url} target="_blank" rel="noopener">{l.label} ↗</a>)}
    <Footer r={r} />
  </>);
}
