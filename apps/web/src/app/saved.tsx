import { useState } from 'preact/hooks';
import { LAYER_IDS, type Place, type SavedApartment, type Suggestion } from '@areareport/core';
import { Badge, Search, CHIP_LABEL } from './ui';
import { uid, type ScoreSnapshot } from '../store';

export function PlacesEditor({ places, onChange }: { places: Place[]; onChange: (p: Place[]) => void }) {
  const [adding, setAdding] = useState(false);
  const [label, setLabel] = useState('');
  const add = (s: Suggestion) => {
    const p: Place = { id: uid(), label: label.trim() || s.label, address: s.address, lat: s.lat, lng: s.lng, primary: places.length === 0 };
    onChange([...places, p]); setAdding(false); setLabel('');
  };
  return (
    <div class="places">
      <h4>Your places</h4>
      {places.length > 0 && <ul class="list">{places.map(p => (
        <li key={p.id} class="place-row">
          <button class={`star ${p.primary ? 'on' : ''}`} aria-label={p.primary ? `${p.label} is primary` : `Make ${p.label} primary`} aria-pressed={p.primary}
            onClick={() => onChange(places.map(q => ({ ...q, primary: q.id === p.id })))}>★</button>
          <div class="item-txt"><span class="item-name">{p.label}</span><span class="item-detail">{p.address}</span></div>
          <button class="x" aria-label={`Remove ${p.label}`} onClick={() => {
            const rest = places.filter(q => q.id !== p.id);
            if (p.primary && rest[0]) rest[0] = { ...rest[0], primary: true };
            onChange(rest);
          }}>×</button>
        </li>))}</ul>}
      {adding ? (
        <div class="add-place">
          <input class="input" placeholder="Label (Work, School, Gym…)" value={label} onInput={e => setLabel((e.target as HTMLInputElement).value)} aria-label="Place label" />
          <Search id="place-search" placeholder="Place address…" onPick={add} autoFocus compact />
          <button class="btn btn-ghost" onClick={() => setAdding(false)}>Cancel</button>
        </div>
      ) : <button class="btn btn-ghost" onClick={() => setAdding(true)}>+ Add a place</button>}
    </div>
  );
}

export function PrimaryPrompt({ onSave, onSkip }: { onSave: (p: Place) => void; onSkip: () => void }) {
  const [label, setLabel] = useState('Work');
  return (
    <div class="modal-back" role="dialog" aria-modal="true" aria-labelledby="pp-title">
      <div class="modal">
        <h2 id="pp-title">Where do you go most?</h2>
        <p>Your work or school sets the commute score and the travel-time bands. You can add more places later.</p>
        <div class="seg" role="radiogroup" aria-label="Kind of place">
          {['Work', 'School'].map(l => <button key={l} role="radio" aria-checked={label === l} class={label === l ? 'on' : ''} onClick={() => setLabel(l)}>{l}</button>)}
        </div>
        <Search id="primary-search" placeholder={`${label} address…`} autoFocus
          onPick={s => onSave({ id: uid(), label, address: s.address, lat: s.lat, lng: s.lng, primary: true })} />
        <button class="btn btn-ghost skip" onClick={onSkip}>Skip for now</button>
      </div>
    </div>
  );
}

export function SaveForm({ onSave, onCancel }: { onSave: (listingUrl: string, note: string) => void; onCancel: () => void }) {
  const [url, setUrl] = useState('');
  const [note, setNote] = useState('');
  const valid = !url || /^https?:\/\/\S+\.\S+/.test(url.trim());
  return (
    <form class="save-form" onSubmit={e => { e.preventDefault(); if (valid) onSave(url.trim(), note.trim()); }}>
      <label>Listing link <span class="muted">(optional)</span>
        <input class="input" type="url" placeholder="https://www.apartments.com/…" value={url} onInput={e => setUrl((e.target as HTMLInputElement).value)} />
      </label>
      {!valid && <p class="field-err">That doesn’t look like a link.</p>}
      <label>Note <span class="muted">(optional)</span>
        <input class="input" placeholder="2BR, $2,850, top floor" value={note} onInput={e => setNote((e.target as HTMLInputElement).value)} />
      </label>
      <div class="row-btns"><button class="btn btn-brand" type="submit" disabled={!valid}>Save apartment</button><button class="btn btn-ghost" type="button" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

export function SavedList({ apartments, scores, currentAddress, onOpen, onRemove, onCompare }: {
  apartments: SavedApartment[]; scores: Record<string, ScoreSnapshot>; currentAddress?: string;
  onOpen: (a: SavedApartment) => void; onRemove: (a: SavedApartment) => void; onCompare: () => void;
}) {
  if (!apartments.length) return <p class="muted">No saved apartments yet. Open an address and press Save.</p>;
  return (
    <div class="saved">
      <ul class="list">{apartments.map(a => (
        <li key={a.id} class={`saved-row ${a.address === currentAddress ? 'on' : ''}`}>
          <Badge score={scores[a.id]?.overall} size="sm" />
          <button class="saved-open" onClick={() => onOpen(a)}>
            <span class="item-name">{a.address.split(',')[0]}</span>
            <span class="item-detail">{[a.note, a.site].filter(Boolean).join(' · ') || a.address.split(',').slice(1, 3).join(',')}</span>
          </button>
          {a.listingUrl && <a class="ext-sm" href={a.listingUrl} target="_blank" rel="noopener" aria-label="Open listing">Listing ↗</a>}
          <button class="x" aria-label={`Remove ${a.address}`} onClick={() => onRemove(a)}>×</button>
        </li>))}</ul>
      {apartments.length > 1 && <button class="btn btn-ink" onClick={onCompare}>Compare {apartments.length} side by side</button>}
    </div>
  );
}

export function Compare({ apartments, scores, scoring, onClose, onOpen }: {
  apartments: SavedApartment[]; scores: Record<string, ScoreSnapshot>; scoring: string | null;
  onClose: () => void; onOpen: (a: SavedApartment) => void;
}) {
  const best = (id: 'overall' | (typeof LAYER_IDS)[number]) => {
    const vals = apartments.map(a => (id === 'overall' ? scores[a.id]?.overall : scores[a.id]?.scores[id]) ?? null).filter((v): v is number => v != null);
    return vals.length > 1 ? Math.max(...vals) : null;
  };
  return (
    <div class="compare" role="dialog" aria-modal="true" aria-labelledby="cmp-title">
      <header class="compare-head">
        <h2 id="cmp-title">Compare</h2>
        <span class="muted">{scoring ? `Scoring ${scoring}…` : `${apartments.length} saved apartments`}</span>
        <button class="btn btn-ghost" onClick={onClose}>Close</button>
      </header>
      <div class="compare-scroll">
        <table class="compare-table">
          <thead><tr><th scope="col">Sub-score</th>{apartments.map(a => (
            <th key={a.id} scope="col"><button class="cmp-addr" onClick={() => onOpen(a)}>{a.address.split(',')[0]}</button>
              <span class="item-detail">{a.address.split(',').slice(1, 2).join('')}</span>
              {a.listingUrl && <a class="ext-sm" href={a.listingUrl} target="_blank" rel="noopener">Listing ↗</a>}</th>))}</tr></thead>
          <tbody>
            {(['overall', ...LAYER_IDS] as const).map(id => {
              const b = best(id);
              return (
                <tr key={id} class={id === 'overall' ? 'cmp-overall' : ''}>
                  <th scope="row">{id === 'overall' ? 'Overall' : CHIP_LABEL[id]}</th>
                  {apartments.map(a => {
                    const s = scores[a.id];
                    const v = id === 'overall' ? s?.overall : s?.scores[id];
                    return <td key={a.id} class={v != null && v === b ? 'best' : ''}>{s ? <Badge score={v ?? null} size={id === 'overall' ? 'lg' : 'md'} /> : <span class="skeleton tiny" />}</td>;
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p class="muted cmp-foot">Best in each row is outlined. “—” means the layer isn’t available there or couldn’t load. Scores use each apartment’s last report.</p>
    </div>
  );
}
