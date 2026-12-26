import { LAYER_IDS, LAYER_LABEL, RADIUS_LAYERS, type LayerId } from '@areareport/core';

/** Chip order and labels come from core so both apps match. */
export const LAYER_ORDER: LayerId[] = LAYER_IDS;

const UNIT: Record<LayerId, string> = {
  commute: 'travel min',
  food: 'places nearby',
  daily: 'walk min',
  crime: 'incidents / 12 mo',
  noise: 'dB',
  parking: 'walk min',
};

export const LAYER_META: Record<LayerId, { label: string; usesRadius: boolean; unit: string }> = Object.fromEntries(
  LAYER_IDS.map((id) => [id, { label: LAYER_LABEL[id], usesRadius: RADIUS_LAYERS.includes(id), unit: UNIT[id] }]),
) as Record<LayerId, { label: string; usesRadius: boolean; unit: string }>;
