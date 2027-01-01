// Full-screen MapLibre map that draws the active layer on the shared better → worse scale.
// Ornaments live on the left / bottom-left: the top-right corner stays empty (status cluster).
import { Camera, GeoJSONSource, Layer, Map, type CameraRef } from '@maplibre/maplibre-react-native';
import { forwardRef, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';

import { heatRamp, scaleExpression, type GeoJSON, type LatLng, type LayerResult } from '@areareport/core';

import { color } from '@/lib/theme';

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

const IS_POLY = ['in', ['geometry-type'], ['literal', ['Polygon', 'MultiPolygon']]];
const IS_POINT = ['==', ['geometry-type'], 'Point'];
const NO_ROLE = ['!', ['has', 'role']];
// value on features is a 0–100 score (100 = best): same expression as the web app.
const VALUE_COLOR = scaleExpression(['coalesce', ['to-number', ['get', 'value']], 50]);

export interface ReportMapRef {
  flyTo(at: LatLng, zoom?: number): void;
}

interface Props {
  at: LatLng | null;
  result?: LayerResult;
  bottomInset: number;
  places: LatLng[];
}

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

export const ReportMap = forwardRef<ReportMapRef, Props>(function ReportMap({ at, result, bottomInset, places }, ref) {
  const camera = useRef<CameraRef>(null);
  const [rasterFallback, setRasterFallback] = useState(false);

  useImperativeHandle(ref, () => ({
    flyTo: (p, zoom = 14.2) =>
      camera.current?.flyTo({ center: [p.lng, p.lat], zoom, duration: 900, padding: { top: 40, bottom: bottomInset, left: 20, right: 20 } }),
  }));

  const geo = result?.geojson ?? EMPTY;
  const render = result?.render ?? 'fill';
  const polarity = result?.polarity ?? 'more-better';

  const pin = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: [
        ...(at ? [{ type: 'Feature' as const, geometry: { type: 'Point', coordinates: [at.lng, at.lat] }, properties: { role: 'home' } }] : []),
        // Commute draws its own place pins; on other layers show the saved places faintly.
        ...(result?.id === 'commute'
          ? []
          : places.map((p) => ({ type: 'Feature' as const, geometry: { type: 'Point', coordinates: [p.lng, p.lat] }, properties: { role: 'place' } }))),
      ],
    }),
    [at, places, result?.id],
  );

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

      <GeoJSONSource id="layer" data={geo as never}>
        {/* Bands (commute) and grids (noise): filled by score value. */}
        <Layer
          id="fill"
          type="fill"
          filter={['all', IS_POLY, NO_ROLE] as never}
          paint={{ 'fill-color': VALUE_COLOR as never, 'fill-opacity': render === 'fill' ? 0.55 : 0, 'fill-antialias': false }}
        />
        <Layer
          id="fill-edge"
          type="line"
          filter={['all', IS_POLY, NO_ROLE] as never}
          paint={{ 'line-color': color.ink, 'line-opacity': render === 'fill' && result?.id === 'commute' ? 0.25 : 0, 'line-width': 0.8 }}
        />
        {/* Walk-time outline for the radius slider. */}
        <Layer
          id="radius"
          type="line"
          filter={['==', ['get', 'role'], 'radius'] as never}
          paint={{ 'line-color': color.ink, 'line-width': 2, 'line-dasharray': [2, 1.5], 'line-opacity': 0.8 }}
        />
        <Layer
          id="heat"
          type="heatmap"
          filter={['all', IS_POINT, NO_ROLE] as never}
          paint={{
            'heatmap-weight': ['coalesce', ['to-number', ['get', 'weight']], 0.5] as never,
            'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 11, 0.7, 16, 2] as never,
            'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 11, 12, 16, 40] as never,
            'heatmap-color': heatRamp(polarity) as never,
            'heatmap-opacity': render === 'heat' ? 0.8 : 0,
          }}
        />
        {/* 'points' layers (parking) color each place by its walk-time value; heat layers show dots up close. */}
        <Layer
          id="points"
          type="circle"
          filter={['all', IS_POINT, NO_ROLE] as never}
          minzoom={render === 'points' ? 0 : 14.5}
          paint={{
            'circle-radius': render === 'points' ? ['interpolate', ['linear'], ['zoom'], 12, 5, 16, 9] as never : 3.5,
            'circle-color': render === 'points' ? (VALUE_COLOR as never) : color.ink,
            'circle-stroke-color': color.white,
            'circle-stroke-width': 1.5,
            'circle-opacity': result?.id === 'crime' ? 0 : 1,
            'circle-stroke-opacity': result?.id === 'crime' ? 0 : 1,
          }}
        />
        <Layer
          id="point-labels"
          type="symbol"
          filter={['all', IS_POINT, ['has', 'name']] as never}
          minzoom={15.5}
          layout={{
            'text-field': ['get', 'name'] as never,
            'text-size': 11,
            'text-offset': [0, 1],
            'text-anchor': 'top',
            'text-optional': true,
          }}
          paint={{ 'text-color': color.ink, 'text-halo-color': color.white, 'text-halo-width': 1.4 }}
        />
        {/* Commute: places and MBTA stops. */}
        <Layer
          id="stops"
          type="circle"
          filter={['==', ['get', 'role'], 'stop'] as never}
          paint={{ 'circle-radius': 4, 'circle-color': color.white, 'circle-stroke-color': color.ink, 'circle-stroke-width': 2 }}
        />
        <Layer
          id="places"
          type="circle"
          filter={['in', ['get', 'role'], ['literal', ['primary', 'place']]] as never}
          paint={{
            'circle-radius': ['match', ['get', 'role'], 'primary', 9, 6] as never,
            'circle-color': color.ink,
            'circle-stroke-color': color.white,
            'circle-stroke-width': 2.5,
          }}
        />
      </GeoJSONSource>

      <GeoJSONSource id="pins" data={pin as never}>
        <Layer
          id="pin-halo"
          type="circle"
          paint={{
            'circle-radius': ['match', ['get', 'role'], 'home', 16, 10] as never,
            'circle-color': color.ink,
            'circle-opacity': ['match', ['get', 'role'], 'home', 1, 0] as never,
          }}
        />
        <Layer
          id="pin"
          type="circle"
          paint={{
            'circle-radius': ['match', ['get', 'role'], 'home', 10, 6] as never,
            // The address pin is chrome, not data: ink with a brand ring.
            'circle-color': color.ink,
            'circle-stroke-color': ['match', ['get', 'role'], 'home', color.brand, color.white] as never,
            'circle-stroke-width': 2.5,
          }}
        />
      </GeoJSONSource>
    </Map>
  );
});
