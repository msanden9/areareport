import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { autocomplete, geocode, colorFor, textOn, SCALE, type Suggestion, type LayerId, type LayerResult, type TravelMode } from '@areareport/core';

export function Badge({ score, size = 'md' }: { score: number | null | undefined; size?: 'sm' | 'md' | 'lg' }) {
  if (score == null) return <span class={`badge badge-${size} badge-na`} aria-label="no score">—</span>;
  return <span class={`badge badge-${size}`} style={{ background: colorFor(score), color: textOn(score) }} aria-label={`score ${score} of 100`}>{score}</span>;
}

export function MinPill({ minutes, radius, estimated }: { minutes?: number; radius: number; estimated?: boolean }) {
  if (minutes == null) return null;
  const v = Math.max(0, Math.min(100, Math.round((1 - (minutes - 1) / Math.max(4, radius - 1)) * 100)));
  return <span class="minpill" style={{ background: colorFor(v), color: textOn(v) }} title={estimated ? 'Estimated from distance' : 'Routed walk time'}>{estimated ? '≈' : ''}{minutes} min</span>;
}

export function Search({ onPick, placeholder = 'Type an address…', autoFocus, id = 'search', compact }: {
  onPick: (s: Suggestion) => void; placeholder?: string; autoFocus?: boolean; id?: string; compact?: boolean;
}) {
  const [q, setQ] = useState('');
  const [items, setItems] = useState<Suggestion[]>([]);
  const [sel, setSel] = useState(0);
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const ctrl = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    clearTimeout(timer.current);
    if (q.trim().length < 3) { setItems([]); return; }
    timer.current = setTimeout(async () => {
      ctrl.current?.abort();
      const c = new AbortController(); ctrl.current = c;
      try {
        const r = await autocomplete(q, undefined, c.signal);
        if (c.signal.aborted) return;
        setItems(r); setSel(0); setErr(''); setOpen(true);
      } catch {
        if (!c.signal.aborted) { setItems([]); setErr('Suggestions are unavailable — press Enter to search'); }
      }
    }, 250);
  }, [q]);

  const pick = (s: Suggestion) => { setQ(''); setItems([]); setOpen(false); onPick(s); };
  const submit = async () => {
    if (items[sel]) return pick(items[sel]);
    if (q.trim().length < 3) return;
    setBusy(true);
    try {
      const hit = await geocode(q.trim());
      if (hit) pick(hit); else setErr('No match — try adding the city');
    } catch { setErr('Search is unavailable right now — try again'); }
    finally { setBusy(false); }
  };

  return (
    <div class={`search ${compact ? 'search-compact' : ''}`}>
      <input
        id={id} type="search" value={q} placeholder={placeholder} autoFocus={autoFocus} autocomplete="off" spellcheck={false}
        role="combobox" aria-expanded={open && items.length > 0} aria-controls={`${id}-list`} aria-label="Address"
        onInput={e => { setQ((e.target as HTMLInputElement).value); setErr(''); }}
        onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={e => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setSel(s => Math.min(items.length - 1, s + 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setSel(s => Math.max(0, s - 1)); }
          else if (e.key === 'Enter') { e.preventDefault(); submit(); }
          else if (e.key === 'Escape') setOpen(false);
        }}
      />
      {busy && <span class="search-busy" aria-hidden="true" />}
      {open && items.length > 0 && (
        <ul class="suggest" id={`${id}-list`} role="listbox">
          {items.map((s, i) => (
            <li key={`${s.lat},${s.lng},${i}`} role="option" aria-selected={i === sel} class={i === sel ? 'sel' : ''}
              onMouseDown={e => { e.preventDefault(); pick(s); }} onMouseEnter={() => setSel(i)}>
              <strong>{s.label}</strong><span>{s.address.replace(s.label, '').replace(/^,\s*/, '')}</span>
            </li>
          ))}
        </ul>
      )}
      {err && <p class="search-err" role="status">{err}</p>}
    </div>
  );
}

export const CHIP_LABEL: Record<LayerId, string> = { commute: 'Commute', food: 'Food', daily: 'Daily needs', crime: 'Crime', noise: 'Noise', parking: 'Parking' };

export function Chips({ ids, active, onPick, layers }: { ids: LayerId[]; active: LayerId; onPick: (id: LayerId) => void; layers: Partial<Record<LayerId, LayerResult | 'loading'>> }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>('.chip.on');
    const box = ref.current;
    if (el && box) box.scrollTo({ left: Math.max(0, el.offsetLeft - box.offsetLeft - (box.clientWidth - el.offsetWidth) / 2), behavior: 'smooth' });
  }, [active]);
  return (
    <div class="chips" role="tablist" aria-label="Map layer" ref={ref}>
      {ids.map(id => {
        const r = layers[id];
        const dot = r && r !== 'loading' && r.subScore != null ? colorFor(r.subScore) : undefined;
        return (
          <button key={id} role="tab" aria-selected={id === active} class={`chip ${id === active ? 'on' : ''}`} onClick={() => onPick(id)}>
            {dot && <i class="chip-dot" style={{ background: dot }} />}{CHIP_LABEL[id]}
          </button>
        );
      })}
    </div>
  );
}

export function RadiusSlider({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [v, setV] = useState(value);
  const t = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => setV(value), [value]);
  return (
    <label class="slider">
      <span class="slider-label">Nearby means</span>
      <input type="range" min={5} max={30} step={5} value={v} aria-label="Walk-minute radius"
        onInput={e => {
          const n = +(e.target as HTMLInputElement).value; setV(n);
          clearTimeout(t.current); t.current = setTimeout(() => onChange(n), 300);
        }} />
      <span class="slider-value mono">{v} min walk</span>
    </label>
  );
}

export function ModeToggle({ mode, onChange }: { mode: TravelMode; onChange: (m: TravelMode) => void }) {
  const opts: [TravelMode, string][] = [['walk', 'Walk'], ['bike', 'Bike'], ['drive', 'Drive']];
  return (
    <div class="seg" role="radiogroup" aria-label="Commute mode">
      {opts.map(([m, l]) => <button key={m} role="radio" aria-checked={m === mode} class={m === mode ? 'on' : ''} onClick={() => onChange(m)}>{l}</button>)}
    </div>
  );
}

export interface LegendSpec { title: string; better: string; worse: string; ticks?: string[]; kind: 'scale' | 'heat-good' | 'heat-bad' }

/** Always reads Better on the left, Worse on the right, whatever the layer's polarity. */
export function Legend({ spec }: { spec: LegendSpec | null }) {
  if (!spec) return null;
  const grad = spec.kind === 'heat-bad'
    ? 'linear-gradient(90deg, rgba(231,223,196,.3), #e7dfc4, #f2a65a, #d6602a, #962a12)'
    : spec.kind === 'heat-good'
      ? 'linear-gradient(90deg, #1b4b8a, #2f78b7, #79b0d6, rgba(121,176,214,.3))'
      : `linear-gradient(90deg, ${SCALE.map(s => s.color).join(', ')})`;
  return (
    <div class="legend" aria-label={`Legend: ${spec.title}`}>
      <div class="legend-title">{spec.title}</div>
      <div class="legend-ends"><span>Better</span><span>Worse</span></div>
      <div class="legend-bar" style={{ background: grad }} />
      {spec.ticks ? <div class="legend-ticks mono">{spec.ticks.map(t => <span key={t}>{t}</span>)}</div>
        : <div class="legend-ticks"><span>{spec.better}</span><span>{spec.worse}</span></div>}
    </div>
  );
}

/** Fixed-row-height virtual list so long POI lists stay cheap. */
export function VirtualList<T>({ items, row, height = 52, max = 7, keyOf }: { items: T[]; row: (t: T) => ComponentChildren; height?: number; max?: number; keyOf: (t: T) => string }) {
  const [top, setTop] = useState(0);
  const viewH = Math.min(items.length, max) * height;
  const first = Math.max(0, Math.floor(top / height) - 4);
  const last = Math.min(items.length, Math.ceil((top + viewH) / height) + 4);
  return (
    <div class="vlist" style={{ height: viewH }} onScroll={e => setTop((e.target as HTMLElement).scrollTop)}>
      <div style={{ height: items.length * height, position: 'relative' }}>
        {items.slice(first, last).map((t, i) => (
          <div key={keyOf(t)} class="vrow" style={{ top: (first + i) * height, height }}>{row(t)}</div>
        ))}
      </div>
    </div>
  );
}

export function Toast({ text }: { text: string }) {
  return text ? <div class="toast" role="status">{text}</div> : null;
}
