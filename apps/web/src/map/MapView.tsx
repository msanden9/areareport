import { useEffect, useRef } from 'preact/hooks';
import maplibregl, { type Map as MlMap, type StyleSpecification, type GeoJSONSource } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { scaleExpression, heatRamp, type LayerResult, type LayerId, type GeoJSON } from '@areareport/core';

const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
const RASTER_STYLE: StyleSpecification = {
  version: 8,
  sources: { osm: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19, attribution: '© OpenStreetMap contributors' } },
  layers: [{ id: 'osm', type: 'raster', source: 'osm', paint: { 'raster-saturation': -0.85, 'raster-contrast': -0.1 } }],
};

/** OpenFreeMap vector tiles (keyless); OSM raster if the style can't load. */
async function pickStyle(): Promise<StyleSpecification | string> {
  try {
    const res = await fetch(STYLE_URL, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) throw new Error(String(res.status));
    const style = await res.json() as StyleSpecification;
    return style;
  } catch { return RASTER_STYLE; }
}

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
const BOSTON: [number, number] = [-71.075, 42.355];

export interface MapProps {
  center: { lat: number; lng: number } | null;
  result: LayerResult | null;
  active: LayerId;
  padding: { top: number; right: number; bottom: number; left: number };
  zoomHint: number;
  /** Extra points the camera should keep in view (e.g. the primary place on Commute). */
  fit?: { lat: number; lng: number }[];
}

function addOverlay(map: MlMap) {
  map.addSource('data', { type: 'geojson', data: EMPTY as never });
  map.addLayer({ id: 'data-fill', type: 'fill', source: 'data', filter: ['all', ['==', ['geometry-type'], 'Polygon'], ['has', 'value']],
    paint: { 'fill-color': scaleExpression(['get', 'value']) as never, 'fill-opacity': 0.62, 'fill-antialias': false } });
  map.addLayer({ id: 'data-fill-line', type: 'line', source: 'data', filter: ['all', ['==', ['geometry-type'], 'Polygon'], ['has', 'minutes'], ['!', ['has', 'role']]],
    paint: { 'line-color': '#121317', 'line-opacity': 0.35, 'line-width': 0.8 } });
  map.addLayer({ id: 'data-heat', type: 'heatmap', source: 'data', filter: ['all', ['==', ['geometry-type'], 'Point'], ['has', 'weight']],
    paint: {
      'heatmap-weight': ['get', 'weight'] as never,
      'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 11, 0.6, 16, 1.6] as never,
      'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 11, 10, 14, 22, 17, 44] as never,
      'heatmap-opacity': 0.85,
      'heatmap-color': heatRamp('more-better') as never,
    } });
  map.addLayer({ id: 'radius-line', type: 'line', source: 'data', filter: ['==', ['get', 'role'], 'radius'],
    paint: { 'line-color': '#121317', 'line-width': 2, 'line-dasharray': [2, 1.5] } });
  map.addLayer({ id: 'data-circle', type: 'circle', source: 'data', filter: ['all', ['==', ['geometry-type'], 'Point'], ['has', 'value']],
    paint: {
      'circle-color': scaleExpression(['get', 'value']) as never,
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 3, 16, 7] as never,
      'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.2,
    } });
  map.addLayer({ id: 'stops', type: 'circle', source: 'data', filter: ['==', ['get', 'role'], 'stop'],
    paint: { 'circle-color': '#ffffff', 'circle-radius': 4.5, 'circle-stroke-color': '#121317', 'circle-stroke-width': 2 } });
  map.addLayer({ id: 'places', type: 'circle', source: 'data', filter: ['in', ['get', 'role'], ['literal', ['primary', 'place']]],
    paint: { 'circle-color': '#121317', 'circle-radius': ['case', ['==', ['get', 'role'], 'primary'], 8, 6] as never, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2.5 } });
}

export function MapView(props: MapProps) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const ready = useRef(false);
  const marker = useRef<maplibregl.Marker | null>(null);
  const latest = useRef(props);
  latest.current = props;

  const camera = () => {
    const m = map.current; if (!m || !ready.current) return;
    const { center, zoomHint, padding } = latest.current;
    if (!center) { marker.current?.remove(); marker.current = null; return; }
    if (!marker.current) {
      const pin = document.createElement('div');
      pin.className = 'home-pin';
      pin.innerHTML = '<span></span>';
      marker.current = new maplibregl.Marker({ element: pin, anchor: 'bottom' });
    }
    marker.current.setLngLat([center.lng, center.lat]).addTo(m);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fit = latest.current.fit ?? [];
    if (fit.length) {
      const pts = [center, ...fit];
      const lats = pts.map(p => p.lat), lngs = pts.map(p => p.lng);
      const cam = m.cameraForBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: { top: padding.top + 60, bottom: padding.bottom + 60, left: padding.left + 60, right: padding.right + 60 } });
      if (cam?.zoom != null && cam.zoom < zoomHint) {
        m.easeTo({ center: cam.center, zoom: Math.max(10, cam.zoom), duration: reduce ? 0 : 600 });
        return;
      }
    }
    m.easeTo({ center: [center.lng, center.lat], zoom: zoomHint, padding, duration: reduce ? 0 : 600 });
  };

  const applyData = () => {
    const m = map.current; if (!m || !ready.current) return;
    const { result, active } = latest.current;
    (m.getSource('data') as GeoJSONSource).setData((result?.geojson ?? EMPTY) as never);
    const heat = result?.render === 'heat';
    m.setPaintProperty('data-heat', 'heatmap-color', heatRamp(result?.polarity ?? 'more-better') as never);
    m.setLayoutProperty('data-heat', 'visibility', heat || result?.render === 'points' ? 'visible' : 'none');
    m.setPaintProperty('data-heat', 'heatmap-opacity', result?.render === 'points' ? 0.45 : 0.85);
    m.setLayerZoomRange('data-circle', heat ? 14.5 : 0, 24);
    m.setPaintProperty('data-fill', 'fill-opacity', active === 'noise' ? 0.7 : 0.55);
  };

  useEffect(() => {
    let cancelled = false;
    pickStyle().then(style => {
      if (cancelled || !el.current) return;
      const m = new maplibregl.Map({
        container: el.current, style, center: BOSTON, zoom: 11.5, attributionControl: false,
        fadeDuration: 0, maxPitch: 0, dragRotate: false, pitchWithRotate: false,
      });
      m.touchZoomRotate.disableRotation();
      m.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
      if (window.matchMedia('(min-width: 900px)').matches) m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-left');
      m.on('load', () => { addOverlay(m); ready.current = true; camera(); applyData(); });
      m.on('error', e => { if (!/tile|glyph|sprite|source/i.test(String(e.error?.message))) console.warn('map', e.error?.message); });
      map.current = m;
      (window as unknown as { __map: MlMap }).__map = m;
    });
    return () => { cancelled = true; map.current?.remove(); };
  }, []);

  const { center, zoomHint, padding, result, active, fit } = props;
  const fitKey = (fit ?? []).map(p => `${p.lat},${p.lng}`).join(';');
  useEffect(camera, [center?.lat, center?.lng, zoomHint, padding.right, padding.bottom, fitKey]);
  useEffect(applyData, [result, active]);

  return <div ref={el} class="map" role="region" aria-label="Map" />;
}
