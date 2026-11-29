// Full-screen MapLibre map that draws the active layer on the shared better → worse scale.
// Ornaments live on the left / bottom-left: the top-right corner stays empty (status cluster).
import { Camera, GeoJSONSource, Layer, Map, type CameraRef } from '@maplibre/maplibre-react-native';
import { forwardRef, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';

import type { GeoJSON, LatLng, LayerId, LayerResult } from '@areareport/core';

import { SCALE, color } from '@/lib/theme';

// OpenFreeMap: keyless vector tiles. Positron is muted so the heatmap stays the loudest thing.
const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
// Fallback when the vector style can't load: plain OSM raster tiles.
const RASTER_STYLE = {
  version: 8 as const,
  sources: {
    osm: {
      type: 'raster' as const,
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: [{ id: 'osm', type: 'raster' as const, source: 'osm', paint: { 'raster-saturation': -0.6 } }],
};

/** Layers where more points means better (dense = cool); for the rest dense = warm. */
const DENSITY_IS_GOOD: Record<LayerId, boolean> = {
  commute: true,
  food: true,
  daily: true,
  parking: true,
  crime: false,
  noise: false,
};

// value: 0 = better … 1 = worse (the shared scale carried on bands/grids).
const VALUE_COLOR = [
  'interpolate',
  ['linear'],
  ['coalesce', ['to-number', ['get', 'value']], 0.5],
  0, SCALE[0], 0.25, SCALE[1], 0.5, SCALE[2], 0.75, SCALE[3], 1, SCALE[4],
] as const;

function heatColor(goodWhenDense: boolean) {
  const ramp = goodWhenDense ? [...SCALE].reverse() : [...SCALE];
  return [
    'interpolate', ['linear'], ['heatmap-density'],
    0, 'rgba(0,0,0,0)',
    0.12, ramp[0] + '66',
    0.3, ramp[1],
    0.5, ramp[2],
    0.72, ramp[3],
    1, ramp[4],
  ] as const;
}

export interface ReportMapRef {
  flyTo(at: LatLng, zoom?: number): void;
}

interface Props {
  at: LatLng | null;
  active: LayerId;
  result?: LayerResult;
  bottomInset: number;
  places: LatLng[];
}

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

export const ReportMap = forwardRef<ReportMapRef, Props>(function ReportMap({ at, active, result, bottomInset, places }, ref) {
  const camera = useRef<CameraRef>(null);
  const [rasterFallback, setRasterFallback] = useState(false);

  useImperativeHandle(ref, () => ({
    flyTo: (p, zoom = 14.2) =>
      camera.current?.flyTo({ center: [p.lng, p.lat], zoom, duration: 900, padding: { top: 40, bottom: bottomInset, left: 20, right: 20 } }),
  }));

  const data = useMemo(() => {
    const geo = result?.geojson ?? EMPTY;
    const items: GeoJSON.Feature[] = (result?.items ?? []).map((it) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [it.lng, it.lat] },
      properties: { name: it.name, minutes: it.minutes ?? null, kind: it.kind },
    }));
    return { geo, items: { type: 'FeatureCollection' as const, features: items } };
  }, [result]);

  const pin = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: [
        ...(at ? [{ type: 'Feature' as const, geometry: { type: 'Point', coordinates: [at.lng, at.lat] }, properties: { role: 'home' } }] : []),
        ...places.map((p) => ({ type: 'Feature' as const, geometry: { type: 'Point', coordinates: [p.lng, p.lat] }, properties: { role: 'place' } })),
      ],
    }),
    [at, places],
  );

  const showHeat = active === 'crime' || active === 'food' || active === 'daily' || active === 'parking' || active === 'noise';

  return (
    <Map
      style={StyleSheet.absoluteFill}
      mapStyle={rasterFallback ? RASTER_STYLE : STYLE_URL}
      onDidFailLoadingMap={() => setRasterFallback(true)}
      attribution={false} // shown in the sheet footer instead (OSM, OpenFreeMap, data sources)
      logo={false}
      compass={false}
      touchRotate={false}
      touchPitch={false}
      scaleBar={false}
    >
      <Camera
        ref={camera}
        initialViewState={{ center: at ? [at.lng, at.lat] : [-71.0789, 42.3467], zoom: at ? 14.2 : 12 }}
        minZoom={9}
        maxZoom={18}
      />

      <GeoJSONSource id="layer" data={data.geo as never}>
        <Layer
          id="bands"
          type="fill"
          filter={['==', ['geometry-type'], 'Polygon']}
          paint={{ 'fill-color': VALUE_COLOR as never, 'fill-opacity': 0.5, 'fill-antialias': true }}
        />
        <Layer
          id="bands-line"
          type="line"
          filter={['any', ['==', ['geometry-type'], 'Polygon'], ['==', ['geometry-type'], 'LineString']]}
          paint={{ 'line-color': color.ink, 'line-opacity': 0.35, 'line-width': 1 }}
        />
        <Layer
          id="heat"
          type="heatmap"
          filter={['==', ['geometry-type'], 'Point']}
          paint={{
            'heatmap-weight': ['coalesce', ['to-number', ['get', 'weight']], 0.5] as never,
            'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 11, 0.8, 16, 2.2] as never,
            'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 11, 14, 16, 42] as never,
            'heatmap-color': heatColor(DENSITY_IS_GOOD[active]) as never,
            'heatmap-opacity': showHeat ? 0.78 : 0,
          }}
        />
      </GeoJSONSource>

      <GeoJSONSource id="items" data={data.items as never}>
        <Layer
          id="item-dots"
          type="circle"
          minzoom={13}
          paint={{ 'circle-radius': 4, 'circle-color': color.ink, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 }}
        />
        <Layer
          id="item-labels"
          type="symbol"
          minzoom={15.5}
          layout={{
            'text-field': ['get', 'name'] as never,
            'text-size': 11,
            'text-offset': [0, 1.1],
            'text-anchor': 'top',
            'text-optional': true,
          }}
          paint={{ 'text-color': color.ink, 'text-halo-color': '#fff', 'text-halo-width': 1.4 }}
        />
      </GeoJSONSource>

      <GeoJSONSource id="pins" data={pin as never}>
        <Layer
          id="pin-halo"
          type="circle"
          paint={{
            'circle-radius': ['match', ['get', 'role'], 'home', 16, 10] as never,
            'circle-color': '#ffffff',
            'circle-opacity': 0.9,
          }}
        />
        <Layer
          id="pin"
          type="circle"
          paint={{
            'circle-radius': ['match', ['get', 'role'], 'home', 10, 6] as never,
            'circle-color': ['match', ['get', 'role'], 'home', color.brand, color.ink] as never,
            'circle-stroke-color': '#ffffff',
            'circle-stroke-width': 2.5,
          }}
        />
      </GeoJSONSource>
    </Map>
  );
});
