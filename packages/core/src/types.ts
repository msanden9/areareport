// Shared contract between apps/web and apps/mobile. Pure TS: no DOM-only or RN-only imports.
// The web run owns this package; the mobile run changes it only in small, separate commits.
// Extend, don't break: new fields are optional.

export type LatLng = { lat: number; lng: number };

export type LayerId = 'commute' | 'food' | 'daily' | 'crime' | 'noise' | 'parking';

export type TravelMode = 'walk' | 'bike' | 'drive';

export interface Place extends LatLng {
  id: string;
  label: string;          // "Northeastern", "Work"
  address: string;
  primary: boolean;       // exactly one primary place sets the commute score + heatmap
}

export interface SavedApartment extends LatLng {
  id: string;
  address: string;
  listingUrl?: string;    // from the iOS share sheet or pasted on web
  site?: string;          // "apartments.com", "zillow.com"…
  note?: string;
  savedAt: string;        // ISO timestamp
  city?: string;          // "Boston", "Cambridge"… (decides which crime source applies)
}

export interface ReportContext {
  radiusMin: number;      // walk-minute radius for food / daily / parking (5–30, default 15)
  mode: TravelMode;       // commute mode
  places: Place[];
  signal?: AbortSignal;
  city?: string;          // city/town of the address when the geocoder knows it
}

/** One item listed in the panel, e.g. a restaurant with its walk time. */
export interface LayerItem extends LatLng {
  id: string;
  name: string;
  kind: string;           // "restaurant:thai", "grocery", "garage", "Larceny"…
  minutes?: number;       // walk (or commute) minutes from the address
  detail?: string;
  estimated?: boolean;    // minutes estimated from straight-line distance, not routed
}

export interface LayerLink { label: string; url: string }

export interface LayerResult {
  id: LayerId;
  available: boolean;     // false = no data for this area (e.g. crime in Brookline)
  error?: string;         // set when a service failed; UI shows "Couldn't load — retry"
  subScore: number | null;// 0–100; null when unavailable/error (left out of the overall mean)
  verdict: string;        // one plain line: "Grocery 6 min walk, pharmacy 9 min"
  thresholdNote: string;  // how the score was judged: "≤5 min → 100, ≥20 min → 0"
  /** Data the map colors. Heatmap points carry a `weight` 0–1; bands/grids carry `value` on the shared scale. */
  geojson: GeoJSON.FeatureCollection;
  items: LayerItem[];
  /** How the map should draw `geojson`: 'heat' (points), 'fill' (bands/grid), 'points' (circles by value). */
  render?: 'heat' | 'fill' | 'points';
  /** Heatmap polarity: 'more-better' (food, parking) or 'more-worse' (crime). */
  polarity?: 'more-better' | 'more-worse';
  note?: string;          // caveat shown in the panel ("BTS noise data is for trends")
  sources?: string[];     // attribution lines for this layer
  links?: LayerLink[];    // e.g. "Open transit in Google Maps"
  /** Extra layer-specific detail (commute: lines near the address, times to every place). */
  extra?: Record<string, unknown>;
}

export interface Layer {
  id: LayerId;
  label: string;          // chip text
  fetch(at: LatLng, ctx: ReportContext): Promise<LayerResult>;
}

export interface Report {
  at: LatLng;
  address: string;
  layers: Partial<Record<LayerId, LayerResult>>;
  overall: number | null; // equal-weight mean of available sub-scores
}

// Minimal GeoJSON types so core needs no @types package.
export declare namespace GeoJSON {
  type Position = number[];
  interface Geometry { type: string; coordinates: unknown }
  interface Feature { type: 'Feature'; geometry: Geometry; properties: Record<string, unknown> | null }
  interface FeatureCollection { type: 'FeatureCollection'; features: Feature[] }
}
